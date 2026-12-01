const GUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Characters that would break out of a double-quoted argument or be expanded
// by PowerShell / bash inside double quotes.
const UNSAFE_CHARS_REGEX = /["`$\r\n]/;

export function isGuid(value: string): boolean {
    return GUID_REGEX.test(value.trim());
}

/** Returns an error message when the value can't be safely passed to the terminal. */
export function validateTerminalArg(value: string): string | undefined {
    return UNSAFE_CHARS_REGEX.test(value)
        ? 'Value must not contain ", `, $ or line breaks'
        : undefined;
}

export function validateGuid(value: string): string | undefined {
    return isGuid(value) ? undefined : 'Enter a valid ID, e.g. 00000000-0000-0000-0000-000000000000';
}

export function validateRequired(value: string): string | undefined {
    return value.trim() ? validateTerminalArg(value) : 'Value is required';
}

export function validateOptional(value: string): string | undefined {
    return value.trim() ? validateTerminalArg(value) : undefined;
}

export function validateAuthProfileName(value: string): string | undefined {
    const trimmed = value.trim();
    if (!trimmed) {
        return undefined;
    }
    if (trimmed.length > 30) {
        return 'Profile name must be 30 characters or fewer';
    }
    return validateTerminalArg(trimmed);
}

export function validateProfileIndex(value: string): string | undefined {
    return /^[1-9]\d*$/.test(value.trim()) ? undefined : 'Enter a profile index (1 or greater)';
}

export function validateDeploymentProfileName(value: string): string | undefined {
    return /^[\w.-]+$/.test(value.trim())
        ? undefined
        : 'Use letters, numbers, ".", "-" or "_" only';
}

/** Normalizes a comma separated list of logical names ("a, b,,c" -> "a,b,c"). */
export function normalizeEntityList(value: string | undefined): string {
    return (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .join(',');
}
