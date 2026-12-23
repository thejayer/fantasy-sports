/** Right-edge fade only while the scroller can still move further right. */
export function scrollXShowsFade(
  scrollWidth: number,
  clientWidth: number,
  scrollLeft = 0,
  slack = 1,
): boolean {
  return (
    scrollWidth > clientWidth + slack &&
    scrollLeft + clientWidth < scrollWidth - slack
  );
}
