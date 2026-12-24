import { afterEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

const { publishStreetMinyan, publishScheduledMinyan, PublishMinyanError, isDuplicateNearbyError } =
  await import("@/lib/minyan-publish");

afterEach(() => {
  rpcMock.mockReset();
  fromMock.mockReset();
});

describe("isDuplicateNearbyError", () => {
  it("matches the RPC's raised exception message", () => {
    expect(isDuplicateNearbyError("duplicate_nearby")).toBe(true);
  });

  it("does not match unrelated errors", () => {
    expect(isDuplicateNearbyError("permission denied")).toBe(false);
  });
});

describe("publishStreetMinyan", () => {
  const baseParams = {
    prayer: "mincha" as const,
    message: null,
    address: "123 Main St",
    city: "Jerusalem",
    lat: 31.78,
    lng: 35.22,
    scheduledAt: null,
    extraPresent: 2,
    expiresAt: "2026-06-15T14:00:00.000Z",
  };

  it("creates the minyan through the atomic v2 RPC and never inserts the creator row client-side", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: "minyan-1" }], error: null });

    const id = await publishStreetMinyan(baseParams);

    expect(id).toBe("minyan-1");
    expect(rpcMock).toHaveBeenCalledWith("create_street_minyan_v2", {
      _prayer: "mincha",
      _message: null,
      _address: "123 Main St",
      _city: "Jerusalem",
      _lat: 31.78,
      _lng: 35.22,
      _scheduled_at: null,
      _extra_present: 2,
      _expires_at: "2026-06-15T14:00:00.000Z",
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("throws a duplicate_nearby PublishMinyanError when the RPC raises it", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "duplicate_nearby" } });

    const failure = await publishStreetMinyan(baseParams).catch((e) => e);
    expect(failure).toBeInstanceOf(PublishMinyanError);
    expect(failure.kind).toBe("duplicate_nearby");
  });

  it("throws insert_failed for any other RPC error", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "connection reset" } });

    await expect(publishStreetMinyan(baseParams)).rejects.toMatchObject({
      kind: "insert_failed",
    });
  });

  it("throws insert_failed when the RPC returns no row", async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });

    await expect(publishStreetMinyan(baseParams)).rejects.toMatchObject({
      kind: "insert_failed",
    });
  });
});

describe("publishScheduledMinyan", () => {
  const baseParams = {
    prayer: "shacharit" as const,
    message: "bring a coat",
    address: "45 Rue de Rivoli",
    city: "Paris",
    lat: 48.86,
    lng: 2.35,
    scheduledAt: "2026-06-20T06:00:00.000Z",
    expiresAt: "2026-06-20T06:40:00.000Z",
  };

  it("creates the minyan through create_scheduled_minyan and never inserts the creator row client-side", async () => {
    rpcMock.mockResolvedValue({ data: [{ id: "minyan-2" }], error: null });

    const id = await publishScheduledMinyan(baseParams);

    expect(id).toBe("minyan-2");
    expect(rpcMock).toHaveBeenCalledWith("create_scheduled_minyan", {
      _prayer: "shacharit",
      _message: "bring a coat",
      _address: "45 Rue de Rivoli",
      _city: "Paris",
      _lat: 48.86,
      _lng: 2.35,
      _scheduled_at: "2026-06-20T06:00:00.000Z",
      _expires_at: "2026-06-20T06:40:00.000Z",
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("throws duplicate_nearby when the RPC raises it", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "duplicate_nearby" } });

    await expect(publishScheduledMinyan(baseParams)).rejects.toMatchObject({
      kind: "duplicate_nearby",
    });
  });

  it("throws insert_failed for any other RPC error", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "timeout" } });

    await expect(publishScheduledMinyan(baseParams)).rejects.toMatchObject({
      kind: "insert_failed",
    });
  });
});

describe("fallback when the v2 RPCs are not deployed yet", () => {
  const missing = {
    data: null,
    error: {
      code: "PGRST202",
      message: "Could not find the function public.create_street_minyan_v2",
    },
  };

  it("street: falls back to create_street_minyan + creator participant row", async () => {
    rpcMock
      .mockResolvedValueOnce(missing)
      .mockResolvedValueOnce({ data: [{ id: "legacy-1" }], error: null });
    const insert = vi.fn().mockResolvedValue({ error: null });
    fromMock.mockReturnValue({ insert });

    const id = await publishStreetMinyan({
      userId: "user-1",
      prayer: "mincha",
      message: null,
      address: "123 Main St",
      city: null,
      lat: 31.78,
      lng: 35.22,
      scheduledAt: null,
      extraPresent: 0,
      expiresAt: "2026-06-15T14:00:00.000Z",
    });

    expect(id).toBe("legacy-1");
    expect(rpcMock.mock.calls[1][0]).toBe("create_street_minyan");
    expect(fromMock).toHaveBeenCalledWith("minyan_participants");
    expect(insert).toHaveBeenCalledWith({
      minyan_id: "legacy-1",
      user_id: "user-1",
      ready_now: true,
    });
  });

  it("does not fall back without a userId", async () => {
    rpcMock.mockResolvedValue(missing);
    await expect(
      publishScheduledMinyan({
        prayer: "mincha",
        message: null,
        address: "x",
        city: null,
        lat: 1,
        lng: 1,
        scheduledAt: "2026-06-20T06:00:00.000Z",
        expiresAt: "2026-06-20T06:40:00.000Z",
      }),
    ).rejects.toMatchObject({ kind: "insert_failed" });
  });
});
