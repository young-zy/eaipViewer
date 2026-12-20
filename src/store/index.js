import { defineStore } from 'pinia'
import {ref, computed, watch} from "vue";

function storedPreference(key, fallback, validate) {
	const value = ref(fallback)
	try {
		const saved = JSON.parse(localStorage.getItem(key))
		if (validate(saved)) value.value = saved
	} catch {
		// Keep the default if storage is blocked or the saved value is invalid.
	}
	watch(value, next => {
		try {
			localStorage.setItem(key, JSON.stringify(next))
		} catch {
			// The preference still works in memory.
		}
	}, { flush: 'sync' })
	return value
}

const validTheme = ['dark', 'light'];
const validLanguage = ['en', 'cn'];

export const useSettingsStore = defineStore('settings', () => {
	const language = ref('cn');

	const theme = ref('dark');

	const currentTheme = computed(() => {
		return theme.value;
	})

	const currentLanguage = computed(() => {
		return language.value;
	})

	function setTheme(newTheme) {
		if (!validTheme.includes(newTheme)) {
			throw new Error('theme not valid');
		}
		theme.value = newTheme;
		if (newTheme === 'dark') {
			// 设置暗色模式
			document.documentElement.setAttribute('theme-mode', 'dark');
		} else {
			// 重置为浅色模式
			document.documentElement.removeAttribute('theme-mode');
		}
	}

	function setLanguage(newLanguage) {
		if (!validLanguage.includes(newLanguage)) {
			throw new Error('language not valid');
		}
		language.value = newLanguage;
	}

	return { currentTheme, currentLanguage, setTheme, setLanguage };
})

export const useContentStore = defineStore('contentStore', () => {

	const settingsStore = useSettingsStore();

	const filePath = ref('');

	const fileEnPath = ref('');
	const fileName = ref('');
	const fileEnName = ref('');

	const isEmpty = computed(() => {
		return !filePath.value;
	})

	const validType = ['pdf', 'html'];

	const contentType = ref('')

	function setContent(newPath, newEnPath, newType, newName = '', newEnName = newName) {
		if (newPath === '') {
			filePath.value = newPath;
			fileEnPath.value = '';
			fileName.value = '';
			fileEnName.value = '';
			contentType.value = '';
			return
		}
		if (!validType.includes(newType)) {
			throw new Error('contentType not valid');
		}
		filePath.value = newPath;
		fileEnPath.value = newEnPath;
		fileName.value = newName;
		fileEnName.value = newEnName;
		contentType.value = newType;
	}

	const currentType = computed(() => {
		return contentType.value;
	})

	const currentFilePath = computed(() => {
		if (settingsStore.currentLanguage === 'en') {
			return fileEnPath.value;
		}
		return filePath.value;
	})
	const currentFileName = computed(() => settingsStore.currentLanguage === 'en' ? fileEnName.value : fileName.value)

	return {isEmpty, currentFilePath, currentFileName, currentType, setContent};
})


export const useLayoutStore = defineStore('layout', () => {
	const preferredSidebarWidth = storedPreference('eaipViewer.sidebarWidth', 223,
		width => Number.isFinite(width) && width >= 100)
	const sidebarWidth = ref(preferredSidebarWidth.value)

	function saveSidebarWidth() {
		preferredSidebarWidth.value = sidebarWidth.value
	}

	const setSidebarWidth = (newWidth) => {
		sidebarWidth.value = newWidth;
	}

	const resizing =  ref(false);

	const setResizing = (newResizing) => {
		resizing.value = newResizing;
	}


	return {sidebarWidth, preferredSidebarWidth, setSidebarWidth, saveSidebarWidth, resizing, setResizing};
})
