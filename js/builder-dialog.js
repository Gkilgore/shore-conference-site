// Keep the native dialog inside the visible part of the standalone page or tall staff frame.
function positionBuilderDialog(dialog) {
  const frame = window.frameElement;
  const embedded = frame?.id === 'staff-committee-frame';
  const host = embedded ? window.parent : window;
  const viewport = host.visualViewport;
  function position() {
    const rect = embedded ? frame.getBoundingClientRect() : { top: 0, left: 0 };
    const top = viewport?.offsetTop || 0;
    const left = viewport?.offsetLeft || 0;
    const header = embedded ? host.document.querySelector('.masthead')?.getBoundingClientRect() : null;
    const visibleTop = Math.max(rect.top, top, header?.bottom || 0);
    const visibleBottom = Math.min(rect.top + window.innerHeight, top + (viewport?.height || host.innerHeight));
    const visibleLeft = Math.max(rect.left, left);
    const visibleRight = Math.min(rect.left + window.innerWidth, left + (viewport?.width || host.innerWidth));
    const height = Math.max(1, visibleBottom - visibleTop);
    const width = Math.max(1, visibleRight - visibleLeft);
    dialog.style.setProperty('--dialog-y', visibleTop - rect.top + height / 2 + 'px');
    dialog.style.setProperty('--dialog-x', visibleLeft - rect.left + width / 2 + 'px');
    dialog.style.setProperty('--dialog-height', Math.max(1, height - 16) + 'px');
    dialog.style.setProperty('--dialog-width', Math.max(1, width - 16) + 'px');
  }
  position();
  host.addEventListener('scroll', position, true);
  host.addEventListener('resize', position);
  viewport?.addEventListener('resize', position);
  viewport?.addEventListener('scroll', position);
  dialog.addEventListener('close', () => {
    host.removeEventListener('scroll', position, true);
    host.removeEventListener('resize', position);
    viewport?.removeEventListener('resize', position);
    viewport?.removeEventListener('scroll', position);
  }, { once: true });
}
