//go:build linux

package platform

import (
	"errors"
	"os"
	"path/filepath"

	"golang.org/x/sys/unix"
)

// RestoreTrashReceipt restores an app-recorded item into a caller-owned library
// root. RENAME_NOREPLACE atomically rejects overwrite; root-relative opens reject escape.
func RestoreTrashReceipt(receipt TrashReceipt, library *os.Root, relative string) error {
	if !filepath.IsLocal(relative) || filepath.Clean(filepath.Join(library.Name(), relative)) != receipt.Original {
		return errors.New("资源库位置已变化，未恢复文件")
	}
	if err := validateTrashReceipt(receipt); err != nil {
		return err
	}
	trash, err := os.OpenRoot(receipt.Directory)
	if err != nil {
		return err
	}
	defer trash.Close()
	entry, err := trash.Lstat("files/" + receipt.Name)
	if err != nil {
		return err
	}
	if !entry.Mode().IsRegular() {
		return errors.New("回收条目不是普通文件")
	}
	// Recreate removed empty album directories through the retained library root,
	// so even a changed/symlinked parent cannot redirect recovery outside the library.
	if err := library.MkdirAll(filepath.Dir(relative), 0755); err != nil {
		return err
	}
	dst, err := library.Open(filepath.Dir(relative))
	if err != nil {
		return err
	}
	defer dst.Close()
	src, err := trash.Open("files")
	if err != nil {
		return err
	}
	defer src.Close()
	if err := unix.Renameat2(int(src.Fd()), receipt.Name, int(dst.Fd()), filepath.Base(relative), unix.RENAME_NOREPLACE); err != nil {
		return err
	}
	return trash.Remove("info/" + receipt.Name + ".trashinfo")
}

// PurgeTrashReceipt permanently removes a previously trashed regular file using its
// validated OS trash receipt. Missing entries are treated as already purged.
func PurgeTrashReceipt(receipt TrashReceipt) error {
	if err := validateTrashReceipt(receipt); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		// Check whether the info file itself is already gone (manually emptied trash).
		if _, statErr := os.Lstat(filepath.Join(receipt.Directory, "info", receipt.Name+".trashinfo")); errors.Is(statErr, os.ErrNotExist) {
			if _, fileErr := os.Lstat(filepath.Join(receipt.Directory, "files", receipt.Name)); errors.Is(fileErr, os.ErrNotExist) {
				return nil
			}
		}
		return err
	}
	trash, err := os.OpenRoot(receipt.Directory)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	defer trash.Close()
	entry, err := trash.Lstat("files/" + receipt.Name)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			_ = trash.Remove("info/" + receipt.Name + ".trashinfo")
			return nil
		}
		return err
	}
	if !entry.Mode().IsRegular() {
		return errors.New("回收条目不是普通文件")
	}
	if err := trash.Remove("files/" + receipt.Name); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := trash.Remove("info/" + receipt.Name + ".trashinfo"); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}
