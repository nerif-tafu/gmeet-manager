export function getFeedbacks() {
	return {
		is_recording: {
			name: 'Recording active',
			type: 'boolean',
			defaultStyle: {
				color: 0xffffff,
				bgcolor: 0xd93025,
			},
			options: [],
			callback: () => this.bridgeState?.recording === true,
		},
		is_streaming: {
			name: 'Live streaming active',
			type: 'boolean',
			defaultStyle: {
				color: 0xffffff,
				bgcolor: 0xd93025,
			},
			options: [],
			callback: () => this.bridgeState?.streaming === true,
		},
		in_call: {
			name: 'In Meet call',
			type: 'boolean',
			defaultStyle: {
				color: 0xffffff,
				bgcolor: 0x188038,
			},
			options: [],
			callback: () => this.bridgeState?.in_call === true,
		},
		extension_connected: {
			name: 'Extension connected to bridge',
			type: 'boolean',
			defaultStyle: {
				color: 0xffffff,
				bgcolor: 0x1a73e8,
			},
			options: [],
			callback: () => this.bridgeState?.extension_connected === true,
		},
	}
}
