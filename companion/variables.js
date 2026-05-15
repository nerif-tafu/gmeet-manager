export function getVariables() {
	return {
		recording: { name: 'Recording (Yes/No)' },
		streaming: { name: 'Live streaming (Yes/No)' },
		in_call: { name: 'In Google Meet call (Yes/No)' },
		extension_connected: { name: 'Browser extension connected (Yes/No)' },
		meet_url: { name: 'Meet URL' },
	}
}

export function updateVariableValues() {
	const state = this.bridgeState || {}
	const meetUrl = (this.config?.meet_url || '').trim() || state.meet_url || ''

	this.setVariableValues({
		recording: state.recording ? 'Yes' : 'No',
		streaming: state.streaming ? 'Yes' : 'No',
		in_call: state.in_call ? 'Yes' : 'No',
		extension_connected: state.extension_connected ? 'Yes' : 'No',
		meet_url: meetUrl,
	})
}
