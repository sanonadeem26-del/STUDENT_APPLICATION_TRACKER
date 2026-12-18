import { supabase } from './supabaseClient.js';

const PROFILE_FIELDS = 'id, student_number, full_name, department, semester';

function profileError(message, code) {
    const error = new Error(message);
    error.code = code;
    return error;
}

async function findStudentProfile(userId) {
    const { data, error } = await supabase
        .from('students')
        .select(PROFILE_FIELDS)
        .eq('id', userId)
        .maybeSingle();

    if (error) throw error;
    return data;
}

export async function ensureStudentProfile(user, submittedProfile = {}) {
    if (!user?.id) {
        throw profileError('Sign in again to finish your student profile.', 'AUTH_REQUIRED');
    }

    const currentProfile = await findStudentProfile(user.id);
    if (currentProfile) return currentProfile;

    // A teacher or admin can sign in to Supabase Auth, but must not be
    // converted into a student by the student login flow.
    const [teacherResult, adminResult] = await Promise.all([
        supabase.from('teachers').select('id').eq('id', user.id).maybeSingle(),
        supabase.from('admins').select('id').eq('id', user.id).maybeSingle(),
    ]);
    if (teacherResult.error) throw teacherResult.error;
    if (adminResult.error) throw adminResult.error;
    if (teacherResult.data || adminResult.data) {
        throw profileError('This account is not registered as a student. Use the correct sign-in page.', 'ROLE_MISMATCH');
    }

    const metadata = user.user_metadata ?? {};
    const fullName = String(submittedProfile.full_name ?? metadata.full_name ?? '').trim();
    const studentNumber = String(submittedProfile.student_number ?? metadata.student_number ?? '').trim();
    const department = String(submittedProfile.department ?? metadata.department ?? '').trim();
    const semester = Number(submittedProfile.semester ?? metadata.semester);

    if (!fullName || !studentNumber || !department || !Number.isInteger(semester) || semester < 1) {
        throw profileError('Your account is signed in, but student profile details are incomplete. Complete the form to continue.', 'PROFILE_DETAILS_REQUIRED');
    }

    const { data, error } = await supabase
        .from('students')
        .insert({
            id: user.id,
            student_number: studentNumber,
            full_name: fullName,
            department,
            semester,
        })
        .select(PROFILE_FIELDS)
        .single();

    if (!error) return data;

    // A retry or another tab may have inserted this user's profile first.
    // Re-read by Auth UUID; never upsert or overwrite an existing profile.
    const profileAfterInsert = await findStudentProfile(user.id);
    if (profileAfterInsert) return profileAfterInsert;

    if (error.code === '23505') {
        throw profileError('That student registration number is already in use. Check it and retry profile setup; do not register another account.', 'STUDENT_NUMBER_IN_USE');
    }

    throw error;
}
