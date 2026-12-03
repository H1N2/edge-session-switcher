import { APP_NAME } from '../shared/constants';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  root.textContent = `${APP_NAME} — 脚手架已就绪`;
}
