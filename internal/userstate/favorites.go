package userstate

import (
	"context"
	"strings"
	"time"
)

// SetGameFavorite 收藏或取消收藏一个游戏（游戏 ID 为「分类/目录名」，按账号独立）。
func (d *DB) SetGameFavorite(ctx context.Context, userID int64, gameID string, favorite bool) error {
	if userID <= 0 || !validGameID(gameID) {
		return ErrInvalidGamePlay
	}
	if !favorite {
		_, err := d.db.ExecContext(ctx, "DELETE FROM game_favorites WHERE user_id=? AND game_id=?", userID, gameID)
		return err
	}
	_, err := d.db.ExecContext(ctx, "INSERT OR IGNORE INTO game_favorites(user_id, game_id, created_at) VALUES(?,?,?)",
		userID, gameID, time.Now().UTC().Format(time.RFC3339))
	return err
}

// GameFavorites 返回账号收藏的游戏 ID 集合。
func (d *DB) GameFavorites(ctx context.Context, userID int64) (map[string]bool, error) {
	out := map[string]bool{}
	if userID <= 0 {
		return out, nil
	}
	rows, err := d.db.QueryContext(ctx, "SELECT game_id FROM game_favorites WHERE user_id=?", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

// SetGameMarkedDelete 标记或取消标记游戏待删除。
func (d *DB) SetGameMarkedDelete(ctx context.Context, userID int64, gameID string, marked bool) error {
	if userID <= 0 || !validGameID(gameID) {
		return ErrInvalidGamePlay
	}
	if !marked {
		_, err := d.db.ExecContext(ctx, "DELETE FROM game_marked_delete WHERE user_id=? AND game_id=?", userID, gameID)
		return err
	}
	_, err := d.db.ExecContext(ctx, "INSERT OR IGNORE INTO game_marked_delete(user_id, game_id, created_at) VALUES(?,?,?)",
		userID, gameID, time.Now().UTC().Format(time.RFC3339))
	return err
}

// GameMarkedDeletes 返回当前账号标记为待删的游戏 ID 集合。
func (d *DB) GameMarkedDeletes(ctx context.Context, userID int64) (map[string]bool, error) {
	out := map[string]bool{}
	if userID <= 0 {
		return out, nil
	}
	rows, err := d.db.QueryContext(ctx, "SELECT game_id FROM game_marked_delete WHERE user_id=?", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

// GameSizes 批量返回已缓存的游戏目录字节数。
func (d *DB) GameSizes(ctx context.Context, ids []string) (map[string]int64, error) {
	out := make(map[string]int64, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	for start := 0; start < len(ids); start += 100 {
		batch := ids[start:min(start+100, len(ids))]
		placeholders := make([]string, len(batch))
		args := make([]any, len(batch))
		for i, id := range batch {
			placeholders[i], args[i] = "?", id
		}
		rows, err := d.db.QueryContext(ctx, "SELECT game_id, size_bytes FROM game_sizes WHERE game_id IN ("+strings.Join(placeholders, ",")+")", args...)
		if err != nil {
			return out, err
		}
		for rows.Next() {
			var id string
			var sz int64
			if err := rows.Scan(&id, &sz); err == nil {
				out[id] = sz
			}
		}
		rows.Close()
	}
	return out, nil
}

// SaveGameSize 缓存某个游戏的目录大小。
func (d *DB) SaveGameSize(ctx context.Context, gameID string, sizeBytes, dirMtime int64) error {
	if !validGameID(gameID) || sizeBytes < 0 {
		return ErrInvalidGamePlay
	}
	_, err := d.db.ExecContext(ctx, `INSERT INTO game_sizes(game_id, size_bytes, dir_mtime, updated_at) VALUES(?,?,?,?)
		ON CONFLICT(game_id) DO UPDATE SET size_bytes=excluded.size_bytes, dir_mtime=excluded.dir_mtime, updated_at=excluded.updated_at`,
		gameID, sizeBytes, dirMtime, time.Now().UTC().Format(time.RFC3339))
	return err
}

// RemoveGameSize 清理某个游戏的大小缓存。
func (d *DB) RemoveGameSize(ctx context.Context, gameID string) error {
	_, err := d.db.ExecContext(ctx, "DELETE FROM game_sizes WHERE game_id=?", gameID)
	return err
}
