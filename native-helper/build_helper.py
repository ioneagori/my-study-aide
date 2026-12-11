import hashlib,importlib.metadata,json,os,shutil,subprocess,sys,urllib.request,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parent/'dist'/'native-helper'
DENO_URL='https://github.com/denoland/deno/releases/download/v2.9.9/deno-x86_64-pc-windows-msvc.zip'
DENO_SHA='efdeb5d780faba02b4af2dddaaae6b360c188f97f0e43774df56e0240b7aeade'
def main():
 if os.name!='nt':raise SystemExit('Build this package on Windows x64.')
 packages=['faster_whisper','ctranslate2','av','yt_dlp','yt_dlp_ejs','tokenizers','huggingface_hub','onnxruntime']
 command=[sys.executable,'-m','PyInstaller','--noconfirm','--clean','--onedir','--name','my-study-aide-helper','--distpath',str(OUT),'--workpath',str(ROOT.parent/'build'/'native-helper'),'--specpath',str(ROOT.parent/'build')]
 for package in packages:command+=['--collect-all',package]
 if '--reuse-host' not in sys.argv:subprocess.run(command+[str(ROOT/'helper.py')],check=True)
 app=OUT/'my-study-aide-helper';vendor=app/'vendor';vendor.mkdir(exist_ok=True)
 archive=OUT/'deno.zip'
 if not archive.exists():urllib.request.urlretrieve(DENO_URL,archive)
 if hashlib.sha256(archive.read_bytes()).hexdigest()!=DENO_SHA:raise RuntimeError('Deno archive checksum mismatch')
 with zipfile.ZipFile(archive) as file:file.extract('deno.exe',vendor)
 # Use the built-in Windows .NET Framework compiler for the small connection UI.
 compiler=Path(os.environ['WINDIR'])/'Microsoft.NET'/'Framework64'/'v4.0.30319'/'csc.exe'
 subprocess.run([str(compiler),'/nologo','/target:winexe','/out:'+str(OUT/'Install.exe'),'/reference:System.Windows.Forms.dll,System.Drawing.dll,System.Web.Extensions.dll',str(ROOT/'Installer.cs')],check=True)
 shutil.copy2(OUT/'Install.exe',app/'Install.exe')
 licenses=app/'licenses';licenses.mkdir(exist_ok=True);shutil.copy2(ROOT.parent/'LICENSE',licenses/'APP-MIT.txt')
 python_license=Path(sys.base_prefix)/'LICENSE.txt'
 if python_license.exists():shutil.copy2(python_license,licenses/'Python-LICENSE.txt')
 for distribution in importlib.metadata.distributions():
  for file in distribution.files or []:
   if 'license' in str(file).lower() or 'copying' in str(file).lower():
    source=distribution.locate_file(file)
    if source.is_file():
     destination=licenses/distribution.metadata['Name']/str(file).replace('..','_');destination.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,destination)
 urllib.request.urlretrieve('https://raw.githubusercontent.com/denoland/deno/v2.9.9/LICENSE.md',licenses/'Deno-MIT.txt')
 shutil.copy2(ROOT/'README.md',app/'README.md')
 shutil.make_archive(str(ROOT.parent/'dist'/'my-study-aide-helper-windows-0.1.8'),'zip',app)
 print('Built local helper package')
if __name__=='__main__':main()
