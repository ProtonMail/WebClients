import type { DriveCompat } from './useDriveCompat';

export class DriveCompatWrapper {
    private userCompat?: DriveCompat;

    constructor(dto: { userCompat?: DriveCompat }) {
        this.userCompat = dto.userCompat;
    }

    updateCompatInstance(dto: { userCompat?: DriveCompat }) {
        this.userCompat = dto.userCompat;
    }

    getCompatType(): 'private' | 'public' {
        if (this.userCompat) {
            return 'private';
        }

        return 'public';
    }
}
