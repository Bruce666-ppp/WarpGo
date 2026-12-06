import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App/>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => {
    const url = new URL('sw.js',document.baseURI);
    void navigator.serviceWorker.register(url).catch(()=>{});
  };
  if(document.readyState==='complete')register();
  else window.addEventListener('load',register,{once:true});
}
