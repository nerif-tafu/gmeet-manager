function controlAction(instance, id, name) {
	return {
		name,
		options: [],
		callback: async () => {
			instance.bridge.enqueueCommand(id, '')
			instance.log('info', `${name} queued`)
		},
	}
}

export function getActions() {
	const self = this
	return {
		join_meet: {
			name: 'Join Meet (open URL in Chrome)',
			options: [
				{
					id: 'url',
					type: 'textinput',
					label: 'Meet URL (blank = use connection Meet URL)',
					default: '',
				},
			],
			callback: async (event) => {
				const url = (event.options.url || '').trim() || (this.config?.meet_url || '').trim()
				if (!url) {
					this.log('warn', 'Join Meet: no URL configured')
					return
				}
				this.bridge.enqueueCommand('join', url)
				this.log('info', `Join Meet queued: ${url}`)
			},
		},
		leave_meet: {
			name: 'Leave Meet (close Meet tabs)',
			options: [],
			callback: async () => {
				this.bridge.enqueueCommand('leave', '')
				this.log('info', 'Leave Meet queued')
			},
		},
		start_recording: controlAction(self, 'start_recording', 'Start recording'),
		stop_recording: controlAction(self, 'stop_recording', 'Stop recording'),
		toggle_recording: controlAction(self, 'toggle_recording', 'Toggle recording'),
		start_streaming: controlAction(self, 'start_streaming', 'Start live streaming'),
		stop_streaming: controlAction(self, 'stop_streaming', 'Stop live streaming'),
		toggle_streaming: controlAction(self, 'toggle_streaming', 'Toggle live streaming'),
	}
}
