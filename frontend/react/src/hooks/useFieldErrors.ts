import { useCallback, useState } from 'react';

/**
 * Shows a form's field errors only once they matter: after the user leaves a field (`touch`)
 * or tries to submit (`touchAll`, which says whether the form is free of errors). Errors come
 * from the caller's own validation, so they stay in step with what would be sent.
 */
export function useFieldErrors<Field extends string>(errors: Partial<Record<Field, string>>) {
    const [touched, setTouched] = useState<Set<Field>>(() => new Set());
    const [submitted, setSubmitted] = useState(false);

    const touch = useCallback((field: Field) => {
        setTouched(current => (current.has(field) ? current : new Set(current).add(field)));
    }, []);

    const errorFor = (field: Field): string | undefined => (submitted || touched.has(field) ? errors[field] : undefined);

    const touchAll = (): boolean => {
        setSubmitted(true);
        return Object.values(errors).every(message => !message);
    };

    return { errorFor, touch, touchAll };
}
