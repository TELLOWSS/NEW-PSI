const {app,BrowserWindow,ipcMain,dialog}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
let win;
app.whenReady().then(()=>{
 win=new BrowserWindow({width:1440,height:1000,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',e=>e.preventDefault());
 win.loadFile(path.join(__dirname,'dist','index.html'));
});
app.on('window-all-closed',()=>app.quit());
ipcMain.handle('studio:pdf',async(event)=>{
 if(event.sender!==win.webContents)throw Error('Unauthorized');
 const result=await dialog.showSaveDialog(win,{defaultPath:'PSI-education.pdf',filters:[{name:'PDF',extensions:['pdf']}]});
 if(result.canceled)return false;
 const data=await win.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true});
 await fs.writeFile(result.filePath,data);return true;
});
