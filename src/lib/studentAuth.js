
import { supabase } from './supabaseClient.js';

const STUDENT_FIELDS =
    'id, student_number, full_name, email, department, semester, created_at';

function profileError(message, code) {
    const error = new Error(message);
    error.code = code;
    return error;
}

async function findStudentProfile(userId) {
    const { data, error } = await supabase
        .from('students')
        .select(STUDENT_FIELDS)
        .eq('id', userId)
        .maybeSingle();

    if (error) {
        throw error;
    }

    return data;
}

export async function ensureStudentProfile(
    user,
    submittedProfile = {}
) {
    if (!user?.id) {
        throw profileError(
            'Your session has expired. Please sign in again.',
            'AUTH_REQUIRED'
        );
    }

    // Check whether this student already has a record.
    const currentProfile = await findStudentProfile(user.id);

    if (currentProfile) {
        return currentProfile;
    }

    // Get student details from the submitted form or Auth metadata.
    const metadata = user.user_metadata ?? {};

    const fullName = String(
        submittedProfile.full_name ?? metadata.full_name ?? ''
    ).trim();

    const studentNumber = String(
        submittedProfile.student_number ?? metadata.student_number ?? ''
    ).trim();

    const department = String(
        submittedProfile.department ?? metadata.department ?? ''
    ).trim();

    const semester = Number(
        submittedProfile.semester ?? metadata.semester
    );

    if (
        !fullName ||
        !studentNumber ||
        !department ||
        !Number.isInteger(semester) ||
        semester < 1
    ) {
        throw profileError(
            'Your student profile was not found. Please complete your student details.',
            'PROFILE_DETAILS_REQUIRED'
        );
    }

    // Do not insert directly from the frontend.
    // The backend must create the student record securely.
    throw profileError(
        'Your account exists, but your student record was not found. Please try profile recovery.',
        'PROFILE_NOT_FOUND'
    );
}
