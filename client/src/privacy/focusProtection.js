// The window also loses focus while the browser shows its own file or screen
// picker. That is not the person leaving, so it is ignored.
let pickerOpen = false;

// Call before opening a browser picker, and call the result when it has closed.
export function allowPicker() {
  pickerOpen = true;
  return () => {
    pickerOpen = false;
  };
}

// The person clicked somewhere else, for example another program.
export function watchFocus(onBlur) {
  const blur = () => !pickerOpen && onBlur();
  const done = () => {
    pickerOpen = false;
  };
  const click = (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'file') pickerOpen = true;
  };
  window.addEventListener('blur', blur);
  window.addEventListener('focus', done);
  window.addEventListener('pointerdown', done, true);
  document.addEventListener('click', click, true);
  document.addEventListener('change', done, true);
  document.addEventListener('cancel', done, true);
  return () => {
    window.removeEventListener('blur', blur);
    window.removeEventListener('focus', done);
    window.removeEventListener('pointerdown', done, true);
    document.removeEventListener('click', click, true);
    document.removeEventListener('change', done, true);
    document.removeEventListener('cancel', done, true);
  };
}