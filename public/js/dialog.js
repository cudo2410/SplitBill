export function enhanceDialog(dialogEl) {
  if (!dialogEl) return null;

  // Fallback light-dismiss for browsers without native <dialog closedby="any">
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialogEl.addEventListener('click', (event) => {
      if (event.target !== dialogEl) return;
      const rect = dialogEl.getBoundingClientRect();
      const isInside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isInside) {
        dialogEl.close();
      }
    });
  }

  return dialogEl;
}

export function openModal(dialogEl) {
  if (!dialogEl) return;
  if (!dialogEl.open) {
    dialogEl.showModal();
  }
}

export function closeModal(dialogEl) {
  if (!dialogEl) return;
  if (dialogEl.open) {
    dialogEl.close();
  }
}
