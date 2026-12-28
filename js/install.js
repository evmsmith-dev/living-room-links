// "Install the app" on the start screen. Chrome says when it can be installed, and the button opens
// Chrome's own install prompt. It never shows once the game is installed.
const button = document.getElementById('install');
let prompt = null;

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // use our button instead of Chrome's bar
  prompt = e;
  button.hidden = false;
});
addEventListener('appinstalled', () => (button.hidden = true));
button.onclick = () => {
  button.hidden = true; // a prompt can only be used once. Chrome offers another later.
  prompt?.prompt();
  prompt = null;
};
