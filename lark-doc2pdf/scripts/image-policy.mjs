const PLACEHOLDER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="360" viewBox="0 0 800 360"><rect width="800" height="360" fill="#f5f6f7"/><rect x="2" y="2" width="796" height="356" fill="none" stroke="#c9cdd4" stroke-width="4"/><text x="400" y="175" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" fill="#646a73">Image unavailable</text><text x="400" y="220" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" fill="#8f959e">权限不足或素材已失效</text></svg>';

export function createMissingImagePlaceholder() {
  return `data:image/svg+xml;base64,${Buffer.from(PLACEHOLDER_SVG).toString('base64')}`;
}

export function replaceMissingImageReferences(markdown, missingReferences) {
  const placeholder = createMissingImagePlaceholder();
  let result = markdown;

  for (const reference of missingReferences) {
    const alt = reference.alt || '图片加载失败';
    result = result.replaceAll(
      reference.fullMatch,
      `![${alt}](${placeholder})`,
    );
  }

  return result;
}
