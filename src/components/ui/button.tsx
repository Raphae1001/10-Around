import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * 10 Around button system — one recipe per variant x size.
 *
 * Variants
 *   primary (= default)  filled accent, white text. One per screen. `lg` adds the blue lift shadow.
 *   secondary (= outline) surface + 1px hairline border, ink text.
 *   tertiary              accent text, no fill, always >= 44 tall.
 *   ghost                 ink text, no fill (toolbar / neutral text action), >= 44 tall.
 *   link                  inline accent text link (underline on hover), >= 44 tall.
 *   destructive           filled red — confirmations (Delete forever, Block).
 *   destructive-soft      red text on 8% red — entry points (Delete account, Report, Block).
 *   icon                  white circle + soft shadow, ink glyph — pair with size "icon" / "icon-sm".
 *
 * Sizes
 *   lg       52 tall, radius 16, 16/600, icon 20 — full-width CTAs.
 *   md       44 tall, radius 14, 15/600, icon 18 — pairs, dialogs, inline actions (default).
 *   sm       36 tall pill, 13/600, icon 16 — non-primary chips; hit area extended to 44.
 *   icon     44 circle, glyph 20.
 *   icon-sm  36 circle, glyph 18; hit area extended to 44.
 *
 * Pressed = scale 0.98, disabled = 40% opacity.
 */
const buttonCva = cva(
  "relative inline-flex items-center justify-center whitespace-nowrap font-semibold cursor-pointer select-none transition-[transform,background-color,color,opacity,box-shadow] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-foreground hover:bg-accent/90",
        default: "bg-accent text-accent-foreground hover:bg-accent/90",
        secondary: "bg-surface text-ink border border-hairline hover:bg-surface-muted",
        outline: "bg-surface text-ink border border-hairline hover:bg-surface-muted",
        tertiary: "bg-transparent text-accent hover:bg-accent/10",
        ghost: "bg-transparent text-ink hover:bg-surface-muted",
        link: "bg-transparent text-accent underline-offset-4 hover:underline",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        "destructive-soft": "bg-destructive-soft text-destructive hover:bg-destructive/15",
        icon: "bg-surface text-ink shadow-soft hover:bg-surface-muted",
      },
      size: {
        lg: "h-[52px] gap-2 px-6 rounded-lg text-base [&_svg]:size-5",
        md: "h-11 gap-2 px-4 rounded-md text-[15px] [&_svg]:size-[18px]",
        default: "h-11 gap-2 px-4 rounded-md text-[15px] [&_svg]:size-[18px]",
        sm: "h-9 gap-1.5 px-3.5 rounded-full text-[13px] [&_svg]:size-4 after:absolute after:inset-x-0 after:-inset-y-1",
        icon: "h-11 w-11 shrink-0 rounded-full [&_svg]:size-5",
        "icon-sm":
          "h-9 w-9 shrink-0 rounded-full [&_svg]:size-[18px] after:absolute after:-inset-1",
      },
    },
    compoundVariants: [
      // The single Primary CTA of a screen gets the blue lift.
      { variant: ["primary", "default"], size: "lg", className: "shadow-fab" },
      // Text-only actions keep a 44pt hit area whatever the size.
      {
        variant: ["tertiary", "ghost", "link"],
        size: ["lg", "md", "default"],
        className: "h-11 px-3 text-[15px]",
      },
      {
        variant: ["tertiary", "ghost", "link"],
        size: "sm",
        className: "h-11 px-2 text-[13px] after:hidden",
      },
    ],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

/** Class string for any element (raw <button>, <Link>, <a>) — conflicts resolved via tailwind-merge. */
function buttonVariants(props?: Parameters<typeof buttonCva>[0]): string {
  return cn(buttonCva(props));
}

export type ButtonVariant = NonNullable<VariantProps<typeof buttonCva>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonCva>["size"]>;

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonCva> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={buttonVariants({ variant, size, className })}
        ref={ref}
        {...(asChild ? {} : { type: type ?? "button" })}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
