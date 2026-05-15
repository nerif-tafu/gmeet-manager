import http from 'http'

export const DEFAULT_PORT = 33771

/** Local HTTP bridge between the Chrome extension and Companion. */
export class MeetBridge {
	constructor() {
		this.port = DEFAULT_PORT
		this.server = null
		this.state = {
			recording: false,
			streaming: false,
			in_call: false,
			meet_url: '',
			updated_at: 0,
			extension_connected: false,
		}
		this.commandQueue = []
		this.commandId = 0
		this.onStateChange = null
	}

	start(port) {
		this.port = port || DEFAULT_PORT
		if (this.server) return

		this.server = http.createServer((req, res) => this.#handle(req, res))
		this.server.listen(this.port, '127.0.0.1', () => {})
		this.server.on('error', (err) => {
			if (err.code === 'EADDRINUSE') {
				throw new Error(`Port ${this.port} is already in use`)
			}
			throw err
		})
	}

	stop() {
		if (this.server) {
			this.server.close()
			this.server = null
		}
	}

	#cors(res) {
		res.setHeader('Access-Control-Allow-Origin', '*')
		res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
		res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
	}

	#json(res, code, body) {
		this.#cors(res)
		res.writeHead(code, { 'Content-Type': 'application/json' })
		res.end(JSON.stringify(body))
	}

	async #handle(req, res) {
		if (req.method === 'OPTIONS') {
			this.#cors(res)
			res.writeHead(204)
			res.end()
			return
		}

		const url = new URL(req.url || '/', 'http://127.0.0.1')

		try {
			if (req.method === 'GET' && url.pathname === '/api/status') {
				return this.#json(res, 200, this.state)
			}

			if (req.method === 'POST' && url.pathname === '/api/status') {
				const body = await this.#readBody(req)
				this.state = {
					...this.state,
					recording: Boolean(body.recording),
					streaming: Boolean(body.streaming),
					in_call: Boolean(body.in_call),
					meet_url: body.meet_url || this.state.meet_url,
					updated_at: Date.now(),
					extension_connected: true,
				}
				this.onStateChange?.(this.state)
				return this.#json(res, 200, { ok: true })
			}

			if (req.method === 'POST' && url.pathname === '/api/command') {
				const body = await this.#readBody(req)
				const cmd = {
					id: ++this.commandId,
					action: body.action,
					url: body.url || '',
					created_at: Date.now(),
				}
				this.commandQueue.push(cmd)
				return this.#json(res, 200, cmd)
			}

			if (req.method === 'GET' && url.pathname === '/api/command/next') {
				const cmd = this.commandQueue.shift() || null
				return this.#json(res, 200, cmd)
			}

			if (req.method === 'GET' && url.pathname === '/api/health') {
				return this.#json(res, 200, { ok: true, port: this.port })
			}

			this.#json(res, 404, { error: 'not found' })
		} catch (err) {
			this.#json(res, 500, { error: String(err.message || err) })
		}
	}

	#readBody(req) {
		return new Promise((resolve, reject) => {
			let data = ''
			req.on('data', (chunk) => {
				data += chunk
				if (data.length > 1e6) reject(new Error('body too large'))
			})
			req.on('end', () => {
				try {
					resolve(data ? JSON.parse(data) : {})
				} catch {
					reject(new Error('invalid json'))
				}
			})
			req.on('error', reject)
		})
	}

	enqueueCommand(action, url) {
		const cmd = {
			id: ++this.commandId,
			action,
			url: url || '',
			created_at: Date.now(),
		}
		this.commandQueue.push(cmd)
		return cmd
	}

	markExtensionDisconnected() {
		if (!this.state.extension_connected) return
		this.state.extension_connected = false
		this.onStateChange?.(this.state)
	}
}
