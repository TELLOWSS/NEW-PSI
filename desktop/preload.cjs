const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('psiDesktop',{exportPdf:()=>ipcRenderer.invoke('studio:pdf'),translate:(args)=>ipcRenderer.invoke('studio:translate',args),reviewImage:(args)=>ipcRenderer.invoke('studio:reviewImage',args),illustrate:(args)=>ipcRenderer.invoke('studio:illustrate',args)});
