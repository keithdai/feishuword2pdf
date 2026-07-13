const PX_PER_MM = 96 / 25.4;

export const A4_PAGE_HEIGHT_PX = 297 * PX_PER_MM;

export function chooseAdaptiveBreak({
  remainingHeight,
  blockHeight,
  pageHeight,
  role = 'content-group',
  sparsePageRatio = 0.28,
  minBlockRatio = 0.18,
  tolerance = 8,
}) {
  if (!Number.isFinite(remainingHeight) || !Number.isFinite(blockHeight) ||
    !Number.isFinite(pageHeight) || pageHeight <= 0 || blockHeight <= 0) {
    return { breakBefore: false, reason: 'invalid-measurement' };
  }

  if (role !== 'content-group') {
    return { breakBefore: false, reason: 'non-semantic-block' };
  }

  const contentRatio = blockHeight / pageHeight;
  if (contentRatio >= 0.92) {
    return { breakBefore: false, reason: 'oversized-block' };
  }

  const wouldSplit = blockHeight > remainingHeight + tolerance;
  const leavesSparseTail = remainingHeight / pageHeight < sparsePageRatio &&
    contentRatio >= minBlockRatio;

  if (wouldSplit || leavesSparseTail) {
    return {
      breakBefore: true,
      reason: wouldSplit ? 'avoid-split' : 'avoid-sparse-tail',
    };
  }

  return { breakBefore: false, reason: 'fits-comfortably' };
}

export function millimetersToPixels(value) {
  return Number(value) * PX_PER_MM;
}
