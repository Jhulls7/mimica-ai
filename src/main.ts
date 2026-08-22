import './style.css';
import { App } from './app/App';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Contenedor #app no encontrado.');

const app = new App(root);
window.addEventListener('beforeunload', () => app.dispose(), { once: true });
