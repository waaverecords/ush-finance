import { randomBytes } from 'node:crypto'
import { closeSync, openSync, readSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { getSecret, saveSecret } from './secrets'

const entry = 'database_key'

function header(path: string) {
    const fd = openSync(path, 'r')
    try {
        const bytes = Buffer.alloc(16)
        return bytes.subarray(0, readSync(fd, bytes)).toString('latin1')
    } finally {
        closeSync(fd)
    }
}

export function unlock(con: Database.Database, path: string) {
    // Serialize first use between Electron and MCP before either can write a key.
    const lock = new Database(join(tmpdir(), 'ush-finance-key.lock'), { timeout: 20000 })
    try {
        lock.transaction(() => {
            const prefix = header(path)
            const plain = prefix === 'SQLite format 3\0'
            let saved = getSecret(entry)
            if (!saved && (!prefix || plain)) {
                saved = randomBytes(32).toString('hex')
                saveSecret(entry, saved)
                if (getSecret(entry) !== saved) throw new Error('Could not save the database key.')
            }
            if (!saved || !/^[a-f0-9]{64}$/.test(saved)) throw new Error('The database key is missing from the password store.')
            const key = Buffer.from(saved, 'hex')
            if (plain) {
                // Switching modes checkpoints the old WAL before rekeying.
                if (con.pragma('journal_mode = DELETE', { simple: true }) !== 'delete')
                    throw new Error('Close other copies of Ush Finance before upgrading the database.')
                if (con.rekey(key) !== 0) throw new Error('Could not encrypt the database.')
            } else if (con.key(key) !== 0) throw new Error('Could not unlock the database.')
            con.prepare('SELECT count(*) FROM sqlite_schema').get()
        }).immediate()
    } finally {
        lock.close()
    }
}
