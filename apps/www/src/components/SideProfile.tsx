/** Theme before paint, shared with www /profile (cookie on *.strictlyjayers.com). */
export const SHARED_THEME_INIT_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )sj-theme=([^;]*)/);var t=m&&decodeURIComponent(m[1]);if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t)}document.documentElement.style.setProperty("--color-accent","#ec3013")}catch(e){}`;
