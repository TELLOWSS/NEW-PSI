const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('psiDesktop',{exportPdf:()=>ipcRenderer.invoke('studio:pdf')});
