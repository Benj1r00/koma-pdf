Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")
RootDir = FSO.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = RootDir
WshShell.Run "node """ & RootDir & "\launch.mjs""", 0, False
