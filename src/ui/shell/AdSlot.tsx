/**
 * The one ad place (FR-AD-01 to FR-AD-11): on the morning report, once a day, only when unlocked.
 * The rules around it are finished and tested. The ad library itself is not connected yet, because
 * it needs the company's AdMob account. Until then no ad loads, so nothing is shown (FR-AD-10).
 *
 * To connect it: load the consent form, then the banner, here; call `onShown` when the ad is visible.
 */
export function AdSlot(_props: { onShown: () => void }): null {
  return null;
}
