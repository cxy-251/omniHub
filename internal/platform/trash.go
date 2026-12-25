package platform

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// Trash uses the platform recycle bin and fails instead of permanently deleting files.
func Trash(path string) error {
	if path == "" {
		return errors.New("trash path is required")
	}
	if _, err := os.Lstat(path); err != nil {
		return err
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "linux":
		cmd = exec.Command("gio", "trash", "--", path)
	case "android":
		return trashAndroid(path)
	case "darwin":
		cmd = exec.Command("osascript", "-e", "on run argv\n tell application \"Finder\" to delete (POSIX file (item 1 of argv) as alias)\nend run", path)
	case "windows":
		// The path is passed as data, never interpolated into executable PowerShell source.
		cmd = exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'; Add-Type -AssemblyName Microsoft.VisualBasic; $p=$env:OMNI_TRASH_PATH; if ([System.IO.Directory]::Exists($p)) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }`)
		cmd.Env = append(os.Environ(), "OMNI_TRASH_PATH="+path)
	default:
		return errors.New("recycle bin is unavailable on this platform")
	}
	if out, err := cmd.CombinedOutput(); err != nil {
		if msg := strings.TrimSpace(string(out)); msg != "" {
			return fmt.Errorf("%w：%s", err, msg)
		}
		return err
	}
	return nil
}

func trashAndroid(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	st, err := os.Lstat(abs)
	if err != nil {
		return err
	}
	if st.Mode()&os.ModeSymlink != 0 {
		return errors.New("refusing to trash symlink")
	}
	libRoot := ""
	for dir := filepath.Dir(abs); ; dir = filepath.Dir(dir) {
		if info, e := os.Stat(filepath.Join(dir, "omnilibrary.json")); e == nil && !info.IsDir() {
			libRoot = dir
			break
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
	}
	if libRoot == "" {
		return errors.New("recycle bin is unavailable on this platform")
	}
	trashDir := filepath.Join(libRoot, ".Trash-"+strconv.Itoa(os.Getuid()))
	filesDir := filepath.Join(trashDir, "files")
	infoDir := filepath.Join(trashDir, "info")
	if err := os.MkdirAll(filesDir, 0700); err != nil {
		return err
	}
	if err := os.MkdirAll(infoDir, 0700); err != nil {
		return err
	}
	base := filepath.Base(abs)
	name := base
	var infoFile *os.File
	var infoPath string
	for attempt := 0; attempt < 16; attempt++ {
		if attempt > 0 {
			name = fmt.Sprintf("%s.%d", base, time.Now().UnixNano())
		}
		dstFile := filepath.Join(filesDir, name)
		if _, err := os.Lstat(dstFile); err == nil {
			continue
		}
		infoPath = filepath.Join(infoDir, name+".trashinfo")
		f, err := os.OpenFile(infoPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			if errors.Is(err, os.ErrExist) {
				continue
			}
			return err
		}
		infoFile = f
		break
	}
	if infoFile == nil {
		return errors.New("unable to allocate recycle-bin entry")
	}
	escaped := strings.ReplaceAll(url.PathEscape(abs), "%2F", "/")
	meta := fmt.Sprintf("[Trash Info]\nPath=%s\nDeletionDate=%s\n", escaped, time.Now().Format("2006-01-02T15:04:05"))
	_, writeErr := infoFile.WriteString(meta)
	closeErr := infoFile.Close()
	if writeErr != nil || closeErr != nil {
		_ = os.Remove(infoPath)
		return errors.Join(writeErr, closeErr)
	}
	if err := os.Rename(abs, filepath.Join(filesDir, name)); err != nil {
		_ = os.Remove(infoPath)
		return err
	}
	return nil
}
