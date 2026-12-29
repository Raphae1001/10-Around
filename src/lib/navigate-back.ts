/** Goes back to the previous screen, or calls the fallback (usually /home) when there is none. */
export function navigateBack(
  history: { canGoBack: () => boolean; back: () => void },
  fallback: () => void,
) {
  if (history.canGoBack()) history.back();
  else fallback();
}
