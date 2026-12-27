package staging

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"

	_ "modernc.org/sqlite"
)

var xPIDPattern = regexp.MustCompile(`_([0-9]{6,})(?:_[0-9]+)?\.[^./\\]+$`)

func extractXPID(name string) string {
	m := xPIDPattern.FindStringSubmatch(name)
	if len(m) < 2 {
		return ""
	}
	return m[1]
}

type metaFileUpdate struct {
	path   string
	data   []byte
	remove bool
}

// XArchivePrunePlan holds archive entries and metadata updates gathered before staging deletion.
type XArchivePrunePlan struct {
	root         string
	entries      map[string]bool
	fallbackPIDs map[string]bool
	metaUpdates  []metaFileUpdate
}

// PrepareXArchivePrune inspects a staging batch before files are moved to trash so discarded X
// items can be removed from `.omni_data/download-archive-x.txt.gallery-dl.sqlite3` and batch metadata.
func PrepareXArchivePrune(root, batch string, deletedRelPaths []string) (*XArchivePrunePlan, error) {
	dir, err := BatchDir(root, batch)
	if err != nil {
		return nil, err
	}
	plan := &XArchivePrunePlan{
		root:         root,
		entries:      map[string]bool{},
		fallbackPIDs: map[string]bool{},
	}

	wholeBatch := len(deletedRelPaths) == 0
	delSet := make(map[string]bool, len(deletedRelPaths))
	for _, rel := range deletedRelPaths {
		norm := strings.TrimPrefix(path.Clean("/"+filepath.ToSlash(rel)), "/")
		if norm != "" {
			delSet[norm] = true
		}
	}

	coveredFiles := map[string]bool{}
	entriesInDir, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, de := range entriesInDir {
		name := de.Name()
		if !de.Type().IsRegular() || !strings.HasPrefix(name, "download-meta-") || !strings.HasSuffix(name, ".json") {
			continue
		}
		metaPath := filepath.Join(dir, name)
		raw, err := os.ReadFile(metaPath)
		if err != nil {
			continue
		}
		dec := json.NewDecoder(bytes.NewReader(raw))
		dec.UseNumber()
		var recs []map[string]any
		if err := dec.Decode(&recs); err != nil {
			continue
		}

		keptRecs := make([]map[string]any, 0, len(recs))
		changed := false
		for _, rec := range recs {
			if rec == nil {
				continue
			}
			singleFile, _ := rec["omnihub_file"].(string)
			singleEntry, _ := rec["omnihub_archive_entry"].(string)
			if singleFile != "" {
				norm := strings.TrimPrefix(path.Clean("/"+filepath.ToSlash(singleFile)), "/")
				if singleEntry != "" {
					coveredFiles[norm] = true
				}
				if wholeBatch || delSet[norm] {
					if singleEntry != "" {
						plan.entries[singleEntry] = true
					} else if pid := extractXPID(norm); pid != "" && isXPath(norm) {
						plan.fallbackPIDs[pid] = true
					}
					changed = true
					continue
				}
				keptRecs = append(keptRecs, rec)
				continue
			}

			rawFiles, hasFiles := rec["omnihub_files"].([]any)
			if !hasFiles {
				keptRecs = append(keptRecs, rec)
				continue
			}
			galDir, _ := rec["omnihub_gallery"].(string)
			rawEntries, _ := rec["omnihub_archive_entries"].([]any)

			var keptFiles []any
			var keptEntries []any
			for i, rf := range rawFiles {
				fsStr, ok := rf.(string)
				if !ok {
					continue
				}
				norm := strings.TrimPrefix(path.Clean("/"+filepath.ToSlash(fsStr)), "/")
				fullNorm := norm
				if galDir != "" && !strings.HasPrefix(norm, "gallery/") {
					fullNorm = "gallery/" + galDir + "/" + norm
				}
				var ent string
				if i < len(rawEntries) {
					ent, _ = rawEntries[i].(string)
				}
				if ent != "" {
					coveredFiles[norm] = true
					coveredFiles[fullNorm] = true
				}
				if wholeBatch || delSet[norm] || delSet[fullNorm] {
					if ent != "" {
						plan.entries[ent] = true
					} else if pid := extractXPID(fullNorm); pid != "" && (galDir == "X" || isXPath(fullNorm)) {
						plan.fallbackPIDs[pid] = true
					}
					changed = true
					continue
				}
				keptFiles = append(keptFiles, fsStr)
				if len(rawEntries) > 0 {
					keptEntries = append(keptEntries, ent)
				}
			}

			if len(keptFiles) == 0 {
				changed = true
				continue
			}
			if len(keptFiles) != len(rawFiles) {
				rec["omnihub_files"] = keptFiles
				if len(rawEntries) > 0 {
					rec["omnihub_archive_entries"] = keptEntries
				}
				changed = true
			}
			keptRecs = append(keptRecs, rec)
		}

		if !wholeBatch && changed {
			if len(keptRecs) == 0 {
				plan.metaUpdates = append(plan.metaUpdates, metaFileUpdate{path: metaPath, remove: true})
			} else if encoded, err := json.Marshal(keptRecs); err == nil {
				plan.metaUpdates = append(plan.metaUpdates, metaFileUpdate{path: metaPath, data: encoded})
			}
		}
	}

	if wholeBatch {
		_ = walkFiles(dir, func(rel string, _ fs.FileInfo) {
			if !isXPath(rel) || coveredFiles[rel] || strings.HasSuffix(rel, ".json") {
				return
			}
			if pid := extractXPID(rel); pid != "" {
				plan.fallbackPIDs[pid] = true
			}
		})
	} else {
		for rel := range delSet {
			if !isXPath(rel) || coveredFiles[rel] || strings.HasSuffix(rel, ".json") {
				continue
			}
			if pid := extractXPID(rel); pid != "" {
				plan.fallbackPIDs[pid] = true
			}
		}
	}

	return plan, nil
}

func isXPath(rel string) bool {
	return strings.HasPrefix(rel, "gallery/X/") || strings.HasPrefix(rel, "media_library/shortvideo/X/")
}

// Apply persists updated batch metadata and removes discarded X entries from the library's
// `gallery-dl` archive SQLite database when no matching item remains in the library or staging.
func (p *XArchivePrunePlan) Apply() error {
	if p == nil {
		return nil
	}
	var errs []error
	for _, u := range p.metaUpdates {
		if u.remove {
			if err := os.Remove(u.path); err != nil && !errors.Is(err, os.ErrNotExist) {
				errs = append(errs, err)
			}
		} else if err := os.WriteFile(u.path, u.data, 0o644); err != nil {
			errs = append(errs, err)
		}
	}

	if len(p.entries) == 0 && len(p.fallbackPIDs) == 0 {
		return errors.Join(errs...)
	}

	archiveDB := filepath.Join(p.root, ".omni_data", "download-archive-x.txt.gallery-dl.sqlite3")
	if _, err := os.Stat(archiveDB); err != nil {
		return errors.Join(errs...)
	}

	livePIDs, liveEntries := collectLiveXState(p.root)
	var dropEntries []string
	for e := range p.entries {
		if !liveEntries[e] {
			dropEntries = append(dropEntries, e)
		}
	}
	var dropPIDs []string
	for pid := range p.fallbackPIDs {
		if !livePIDs[pid] {
			dropPIDs = append(dropPIDs, pid)
		}
	}
	if len(dropEntries) == 0 && len(dropPIDs) == 0 {
		return errors.Join(errs...)
	}

	db, err := sql.Open("sqlite", archiveDB)
	if err != nil {
		return errors.Join(append(errs, err)...)
	}
	defer db.Close()

	tx, err := db.Begin()
	if err != nil {
		return errors.Join(append(errs, err)...)
	}
	for _, e := range dropEntries {
		if _, err := tx.Exec("DELETE FROM archive WHERE entry = ?", e); err != nil {
			_ = tx.Rollback()
			return errors.Join(append(errs, err)...)
		}
	}
	for _, pid := range dropPIDs {
		if _, err := tx.Exec("DELETE FROM archive WHERE entry LIKE ?", "twitter"+pid+"_%"); err != nil {
			_ = tx.Rollback()
			return errors.Join(append(errs, err)...)
		}
	}
	if err := tx.Commit(); err != nil {
		return errors.Join(append(errs, err)...)
	}
	return errors.Join(errs...)
}

func collectLiveXState(root string) (map[string]bool, map[string]bool) {
	livePIDs := map[string]bool{}
	liveEntries := map[string]bool{}

	addFile := func(name string) {
		if pid := extractXPID(name); pid != "" {
			livePIDs[pid] = true
		}
	}

	xgdb := filepath.Join(root, "media_library", "gallery", "X", "gallery.db")
	if _, err := os.Stat(xgdb); err == nil {
		if db, err := sql.Open("sqlite", xgdb+"?mode=ro"); err == nil {
			if rows, err := db.Query("SELECT filename FROM photos WHERE deleted_at IS NULL"); err == nil {
				for rows.Next() {
					var fn string
					if rows.Scan(&fn) == nil {
						addFile(fn)
					}
				}
				rows.Close()
			}
			db.Close()
		}
	}

	for _, sub := range []string{"media_library/gallery/X", "media_library/shortvideo/X"} {
		dir := filepath.Join(root, filepath.FromSlash(sub))
		_ = filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
			if err != nil || !d.Type().IsRegular() {
				return nil
			}
			low := strings.ToLower(d.Name())
			if strings.HasSuffix(low, ".db") || strings.HasSuffix(low, ".db-shm") || strings.HasSuffix(low, ".db-wal") || strings.HasSuffix(low, ".json") {
				return nil
			}
			addFile(d.Name())
			return nil
		})
	}

	stgDir := filepath.Join(root, Dir)
	if batches, err := os.ReadDir(stgDir); err == nil {
		for _, b := range batches {
			if !b.IsDir() {
				continue
			}
			bdir := filepath.Join(stgDir, b.Name())
			_ = filepath.WalkDir(bdir, func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return nil
				}
				rel, _ := filepath.Rel(bdir, p)
				rel = filepath.ToSlash(rel)
				if rel == ".incoming" || strings.HasPrefix(rel, ".incoming/") {
					if d.IsDir() {
						return filepath.SkipDir
					}
					return nil
				}
				if !d.Type().IsRegular() {
					return nil
				}
				name := d.Name()
				if filepath.Dir(p) == bdir && strings.HasPrefix(name, "download-meta-") && strings.HasSuffix(name, ".json") {
					if raw, err := os.ReadFile(p); err == nil {
						var recs []map[string]any
						if json.Unmarshal(raw, &recs) == nil {
							for _, rec := range recs {
								if s, ok := rec["omnihub_archive_entry"].(string); ok && s != "" {
									liveEntries[s] = true
								}
								if list, ok := rec["omnihub_archive_entries"].([]any); ok {
									for _, item := range list {
										if s, ok := item.(string); ok && s != "" {
											liveEntries[s] = true
										}
									}
								}
							}
						}
					}
					return nil
				}
				if strings.HasSuffix(strings.ToLower(name), ".json") {
					return nil
				}
				addFile(name)
				return nil
			})
		}
	}

	return livePIDs, liveEntries
}
