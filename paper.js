(function (root, factory) {
  const helpers = factory();
  if (typeof module === 'object' && module.exports) module.exports = helpers;
  else root.SaltPaper = helpers;
})(globalThis, function () {
  const paperColors = { cream: '#fff6d9', peach: '#ffe2dc', sage: '#e0eddb', blue: '#dfeef2' };
  const fonts = {
    default: "'Microsoft YaHei', sans-serif",
    kaiti: "KaiTi, 'Microsoft YaHei', serif",
    songti: "SimSun, serif",
    dengxian: "DengXian, 'Microsoft YaHei', sans-serif",
    mono: "Consolas, 'Microsoft YaHei', monospace"
  };
  const validColor = value => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
  const validImage = value => typeof value === 'string' && value.length <= 3000000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);

  function sanitizeAppearance(value) {
    const input = value && typeof value === 'object' ? value : {};
    return {
      imageData: validImage(input.imageData) ? input.imageData : '',
      paperColor: validColor(input.paperColor) ? input.paperColor : null,
      opacity: Math.max(30, Math.min(100, Number(input.opacity) || 100)),
      fontFamily: Object.hasOwn(fonts, input.fontFamily) ? input.fontFamily : 'default',
      fontColor: validColor(input.fontColor) ? input.fontColor : null
    };
  }

  function applyAppearance(element, value, color) {
    const appearance = sanitizeAppearance(value);
    const customized = Boolean(appearance.imageData || appearance.paperColor || appearance.opacity !== 100 || appearance.fontFamily !== 'default' || appearance.fontColor);
    element.classList.toggle('customized', customized);
    element.style.setProperty('--paper-color', appearance.paperColor || paperColors[color] || paperColors.cream);
    element.style.setProperty('--paper-image', appearance.imageData ? `url("${appearance.imageData}")` : 'none');
    element.style.setProperty('--paper-opacity', String(appearance.opacity / 100));
    element.style.setProperty('--note-font', fonts[appearance.fontFamily]);
    element.style.setProperty('--note-ink', appearance.fontColor || '#596355');
    return appearance;
  }

  return { paperColors, fonts, sanitizeAppearance, applyAppearance };
});
