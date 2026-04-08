export const NO_BACKGROUND_WALLPAPER = "none";

export function isBackgroundDisabled(wallpaper?: string | null): boolean {
	return wallpaper === NO_BACKGROUND_WALLPAPER;
}
