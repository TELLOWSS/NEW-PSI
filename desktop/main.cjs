const {PDFDocument}=require('pdf-lib');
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
 const pdf=await PDFDocument.load(data);
 if(pdf.getPageCount()!==1)throw Error('A4 원페이지 출력 실패: '+pdf.getPageCount()+'페이지');
 const {width,height}=pdf.getPage(0).getSize();
 if(Math.abs(width-595.2756)>2||Math.abs(height-841.8898)>2)throw Error('A4 PDF 규격 오류');
 await fs.writeFile(result.filePath,data);return true;
});
