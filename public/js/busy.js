// Vòng xoay trên nút trong lúc chờ máy chủ. Trả về hàm kết thúc
export function startBusy(button, label) {
  const plain = button.childElementCount === 0;
  const original = button.textContent;
  button.disabled = true;
  button.classList.add('is-busy');
  button.setAttribute('aria-busy', 'true');
  if (label && plain) button.textContent = label;

  return () => {
    button.disabled = false;
    button.classList.remove('is-busy');
    button.removeAttribute('aria-busy');
    if (label && plain && button.textContent === label) button.textContent = original;
  };
}

// Mờ dần dòng sắp xóa rồi mới vẽ lại
export function playLeave(node) {
  if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return Promise.resolve();
  }
  node.classList.add('is-leaving');
  return new Promise((resolve) => setTimeout(resolve, 500));
}
