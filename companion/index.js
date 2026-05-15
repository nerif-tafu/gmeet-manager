import { InstanceBase, InstanceStatus, Regex } from '@companion-module/base'
import { MeetBridge, DEFAULT_PORT } from './bridge.js'
import { getActions } from './actions.js'
import { getFeedbacks } from './feedbacks.js'
import { getVariables, updateVariableValues } from './variables.js'
import UpgradeScripts from './upgrades.js'
import http from 'http'

const STALE_MS = 15000

export default class MeetCompanionInstance extends InstanceBase {
	constructor(internal) {
		super(internal)
		this.config = {}
		this.bridge = new MeetBridge()
		this.bridgeState = {
			recording: false,
			streaming: false,
			in_call: false,
			extension_connected: false,
			meet_url: '',
		}
		this.pollTimer = null
		this.staleTimer = null
	}

	async init(config) {
		this.config = config
		this.bridge.onStateChange = () => this.#applyBridgeState(this.bridge.state)

		try {
			const port = parseInt(this.config.port, 10) || DEFAULT_PORT
			this.bridge.start(port)
		} catch (err) {
			this.updateStatus(InstanceStatus.ConnectionFailure, String(err.message || err))
			this.log('error', `Bridge failed to start: ${err}`)
			return
		}

		this.updateStatus(InstanceStatus.Ok, 'Bridge running — enable extension sync')
		this.#applyBridgeState(this.bridge.state)

		this.initActions()
		this.initFeedbacks()
		this.initVariables()

		const interval = Math.max(250, parseInt(this.config.poll_interval, 10) || 1000)
		this.pollTimer = setInterval(() => this.#pollStatus(), interval)
		this.staleTimer = setInterval(() => this.#checkStale(), 3000)
	}

	async destroy() {
		if (this.pollTimer) clearInterval(this.pollTimer)
		if (this.staleTimer) clearInterval(this.staleTimer)
		this.bridge.stop()
	}

	async configUpdated(config) {
		const oldPort = parseInt(this.config.port, 10) || DEFAULT_PORT
		const newPort = parseInt(config.port, 10) || DEFAULT_PORT
		this.config = config

		if (oldPort !== newPort) {
			this.bridge.stop()
			try {
				this.bridge.start(newPort)
				this.updateStatus(InstanceStatus.Ok)
			} catch (err) {
				this.updateStatus(InstanceStatus.ConnectionFailure, String(err.message || err))
			}
		}

		if (this.pollTimer) clearInterval(this.pollTimer)
		const interval = Math.max(250, parseInt(this.config.poll_interval, 10) || 1000)
		this.pollTimer = setInterval(() => this.#pollStatus(), interval)

		updateVariableValues.bind(this)()
	}

	getConfigFields() {
		return [
			{
				type: 'static-text',
				id: 'info',
				label: 'Setup',
				width: 12,
				value:
					'Install the Meet Companion Chrome extension, reload it, and keep Chrome open. ' +
					'Set the same bridge port here and in the extension (default 33771).',
			},
			{
				type: 'textinput',
				id: 'meet_url',
				label: 'Meet URL',
				width: 12,
				default: 'https://meet.google.com/xxx-xxxx-xxx',
			},
			{
				type: 'textinput',
				id: 'port',
				label: 'Bridge port',
				width: 4,
				default: String(DEFAULT_PORT),
				regex: Regex.PORT,
			},
			{
				type: 'number',
				id: 'poll_interval',
				label: 'Status poll interval (ms)',
				width: 4,
				default: 1000,
				min: 250,
				max: 10000,
			},
		]
	}

	initActions() {
		this.setActionDefinitions(getActions.bind(this)())
	}

	initFeedbacks() {
		this.setFeedbackDefinitions(getFeedbacks.bind(this)())
	}

	initVariables() {
		this.setVariableDefinitions(getVariables.bind(this)())
		updateVariableValues.bind(this)()
	}

	#pollStatus() {
		const port = parseInt(this.config.port, 10) || DEFAULT_PORT
		httpGet(`http://127.0.0.1:${port}/api/status`)
			.then((body) => {
				this.bridge.state = { ...this.bridge.state, ...body }
				this.#applyBridgeState(this.bridge.state)
			})
			.catch(() => {
				this.bridge.markExtensionDisconnected()
				this.#applyBridgeState(this.bridge.state)
			})
	}

	#checkStale() {
		const updated = this.bridge.state.updated_at || 0
		if (!updated) return
		if (Date.now() - updated > STALE_MS) {
			this.bridge.markExtensionDisconnected()
			this.#applyBridgeState(this.bridge.state)
		}
	}

	#applyBridgeState(state) {
		this.bridgeState = state
		updateVariableValues.bind(this)()
		this.checkFeedbacks('is_recording', 'is_streaming', 'in_call', 'extension_connected')
	}
}

function httpGet(url) {
	return new Promise((resolve, reject) => {
		http
			.get(url, (res) => {
				let data = ''
				res.on('data', (c) => (data += c))
				res.on('end', () => {
					try {
						resolve(JSON.parse(data))
					} catch (e) {
						reject(e)
					}
				})
			})
			.on('error', reject)
	})
}

export { UpgradeScripts }
