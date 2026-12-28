declare module '@/utils/user.utils' {
  export function getStoredUser(): any;
  export function getStoredUserRole(): string | null;
  export function isAuthenticated(): boolean;
  export function isAdmin(): boolean;
  export function isPhotographer(): boolean;
  export function isClient(): boolean;
  export function getDisplayName(user?: any): string;
  export function getAvatarUrl(user?: any): string;
  export function clearUserSession(): void;
  export function persistUserSession(args: { user: any; role: string; accessToken: string; refreshToken: string }): void;
}
