import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import './application.css';

const MAX_ATTACHMENTS = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_EXPLANATION_LENGTH = 1500;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const MIME_BY_EXTENSION = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function createId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return [...bytes].map((byte, index) => `${[4, 6, 8, 10].includes(index) ? '-' : ''}${byte.toString(16).padStart(2, '0')}`).join('');
}

function fileExtension(filename) {
    return filename.split('.').pop()?.toLowerCase() || '';
}

function sanitizeFilename(filename, extension) {
    const withoutControls = [...filename.normalize('NFKC')]
        .filter(character => {
            const code = character.charCodeAt(0);
            return code > 31 && code !== 127;
        })
        .join('');
    const safeName = withoutControls
        .replace(/[\\/]/g, '_')
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 160);
    return safeName || `attachment.${extension}`;
}

function formatFileSize(size) {
    return size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function NewApplication() {
    const navigate = useNavigate();
    const [applicationType, setApplicationType] = useState('');
    const [subject, setSubject] = useState('');
    const [description, setDescription] = useState('');
    const [issueExplanation, setIssueExplanation] = useState('');
    const [urgency, setUrgency] = useState('Normal');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const [attachments, setAttachments] = useState([]);
    const [attachmentError, setAttachmentError] = useState('');
    const [applicationId, setApplicationId] = useState(null);
    const [uploadProgress, setUploadProgress] = useState('');
    const [generating, setGenerating] = useState(false);
    const [generationError, setGenerationError] = useState('');
    const [hasGeneratedDraft, setHasGeneratedDraft] = useState(false);

    useEffect(() => {
        if (!success) return undefined;
        const timer = window.setTimeout(() => navigate('/sdashboard', { replace: true }), 1000);
        return () => window.clearTimeout(timer);
    }, [navigate, success]);

    async function generateDraft() {
        setGenerationError('');
        const cleanType = applicationType.trim();
        const cleanExplanation = issueExplanation.trim();
        if (!cleanType) {
            setGenerationError('Enter an application type before generating a draft.');
            return;
        }
        if (cleanExplanation.length < 10 || cleanExplanation.length > MAX_EXPLANATION_LENGTH) {
            setGenerationError(`Describe your issue in at least 10 characters and no more than ${MAX_EXPLANATION_LENGTH}.`);
            return;
        }

        setGenerating(true);
        try {
            const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
            if (sessionError) throw sessionError;
            const accessToken = sessionData.session?.access_token;
            if (!accessToken) throw new Error('Your session has expired. Sign in again to generate a draft.');

            const response = await fetch(`${API_BASE_URL}/api/generate-application`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ application_type: cleanType, explanation: cleanExplanation }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || 'Draft generation failed. Please try again.');
            if (typeof result.subject !== 'string' || typeof result.description !== 'string') {
                throw new Error('The AI returned an invalid draft. Please try again.');
            }

            setSubject(result.subject);
            setDescription(result.description);
            setHasGeneratedDraft(true);
        } catch (generationFailure) {
            setGenerationError(generationFailure.message || 'Draft generation failed. Please try again in a moment.');
        } finally {
            setGenerating(false);
        }
    }

    function handleAttachmentSelection(event) {
        const selected = Array.from(event.target.files ?? []);
        const errors = [];
        const accepted = [];
        let remainingSlots = MAX_ATTACHMENTS - attachments.length;

        for (const file of selected) {
            const extension = fileExtension(file.name);
            const expectedMime = MIME_BY_EXTENSION[extension];
            if (!expectedMime || (file.type && file.type !== expectedMime && file.type !== 'application/octet-stream')) {
                errors.push(`${file.name}: unsupported format. Choose PDF, JPG, JPEG, PNG, or DOCX.`);
            } else if (file.size > MAX_FILE_SIZE) {
                errors.push(`${file.name}: exceeds the 10 MB per-file limit.`);
            } else if (remainingSlots <= 0) {
                errors.push(`${file.name}: an application can have no more than ${MAX_ATTACHMENTS} files.`);
            } else {
                accepted.push({ id: createId(), file, uploaded: false, error: '' });
                remainingSlots -= 1;
            }
        }

        if (accepted.length) setAttachments(current => [...current, ...accepted]);
        setAttachmentError(errors.join(' '));
        event.target.value = '';
    }

    function removeAttachment(fileId) {
        if (applicationId || loading) return;
        setAttachments(current => current.filter(item => item.id !== fileId));
        setAttachmentError('');
    }

    async function uploadPendingAttachments(targetApplicationId) {
        const pending = attachments.filter(item => !item.uploaded);
        if (!pending.length) return [];
        const failures = [];

        for (let index = 0; index < pending.length; index += 1) {
            const item = pending[index];
            const extension = fileExtension(item.file.name);
            const safeName = sanitizeFilename(item.file.name, extension);
            const objectPath = `${targetApplicationId}/${item.id}/${safeName}`;
            setUploadProgress(`Uploading ${index + 1} of ${pending.length}: ${item.file.name}`);
            setAttachments(current => current.map(file => file.id === item.id ? { ...file, error: '' } : file));

            try {
                const { error: uploadError } = await supabase.storage
                    .from('application-attachments')
                    .upload(objectPath, item.file, {
                        contentType: MIME_BY_EXTENSION[extension],
                        upsert: false,
                    });
                if (uploadError) {
                    // A transport failure may hide a successful Storage write.
                    // Check the same stable path before allowing a retry.
                    const { data: existingFiles, error: listError } = await supabase.storage
                        .from('application-attachments')
                        .list(`${targetApplicationId}/${item.id}`, { search: safeName });
                    if (listError || !existingFiles?.some(existingFile => existingFile.name === safeName)) {
                        throw uploadError;
                    }
                }
                setAttachments(current => current.map(file => file.id === item.id ? { ...file, uploaded: true, error: '' } : file));
            } catch (uploadError) {
                const message = uploadError.message || 'Upload failed.';
                failures.push({ name: item.file.name, message });
                setAttachments(current => current.map(file => file.id === item.id ? { ...file, error: message } : file));
            }
        }

        setUploadProgress('');
        return failures;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError('');

        const cleanType = applicationType.trim();
        const cleanSubject = subject.trim();
        const cleanDescription = description.trim();

        if (!applicationId && (!cleanType || !cleanSubject || !cleanDescription)) {
            setError('Complete all required fields before submitting.');
            return;
        }
        if (!applicationId && cleanDescription.length < 10) {
            setError('Please add a little more detail to your description.');
            return;
        }
        if (!applicationId && attachments.length > MAX_ATTACHMENTS) {
            setAttachmentError(`An application can have no more than ${MAX_ATTACHMENTS} files.`);
            return;
        }

        setLoading(true);
        try {
            let targetApplicationId = applicationId;
            if (!targetApplicationId) {
                const { data, error: authError } = await supabase.auth.getUser();
                if (authError || !data.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const { data: application, error: insertError } = await supabase
                    .from('applications')
                    .insert({
                        student_id: data.user.id,
                        application_type: cleanType,
                        subject: cleanSubject,
                        description: cleanDescription,
                        urgency,
                    })
                    .select('id')
                    .single();

                if (insertError) throw insertError;
                if (!application?.id) throw new Error('The application was created but its ID could not be confirmed. Contact support before submitting again.');
                targetApplicationId = application.id;
                setApplicationId(targetApplicationId);
            }

            const failedUploads = await uploadPendingAttachments(targetApplicationId);
            if (failedUploads.length) {
                const failedNames = failedUploads.map(file => file.name).join(', ');
                setError(`Your application was created, but these documents did not upload: ${failedNames}. Retry to upload only the failed documents; another application will not be created.`);
                return;
            }
            setSuccess(true);
        } catch (submitError) {
            setError(submitError.message || 'Your application could not be submitted. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="application-page">
            <section className="application-card" aria-labelledby="application-title">
                <Link className="application-back" to="/sdashboard">← Back to dashboard</Link>
                <p className="application-eyebrow">STUDENT PORTAL</p>
                <h1 id="application-title">New application</h1>
                <p className="application-intro">Tell us what you need. You can track your request from your dashboard.</p>

                {success ? (
                    <div className="application-success" role="status">
                        <span className="application-success-icon" aria-hidden="true">✓</span>
                        <div>
                            <strong>Application submitted</strong>
                            <p>Taking you back to your dashboard…</p>
                        </div>
                    </div>
                ) : (
                    <form className="application-form" onSubmit={handleSubmit}>
                        <label htmlFor="application-type">Application type</label>
                        <input
                            id="application-type"
                            name="application_type"
                            value={applicationType}
                            onChange={event => setApplicationType(event.target.value)}
                            placeholder="For example, transcript request"
                            maxLength={100}
                            required
                            disabled={Boolean(applicationId) || loading || generating}
                        />

                        <label htmlFor="application-issue-explanation">Briefly explain your issue</label>
                        <textarea
                            id="application-issue-explanation"
                            name="issue_explanation"
                            value={issueExplanation}
                            onChange={event => setIssueExplanation(event.target.value)}
                            placeholder="Share the facts you want included in your application"
                            rows={3}
                            maxLength={MAX_EXPLANATION_LENGTH}
                            disabled={Boolean(applicationId) || loading || generating}
                            aria-describedby="application-issue-hint application-issue-count"
                        />
                        <span id="application-issue-hint" className="application-field-hint">The draft will use only the details you provide here.</span>
                        <span id="application-issue-count" className="application-character-count">{issueExplanation.length}/{MAX_EXPLANATION_LENGTH}</span>
                        <button
                            className="application-generate"
                            type="button"
                            onClick={generateDraft}
                            disabled={Boolean(applicationId) || loading || generating}
                        >
                            {generating ? 'Generating draft…' : hasGeneratedDraft ? 'Regenerate' : 'Generate with AI'}
                        </button>
                        {generationError && <p className="application-error" role="alert">{generationError}</p>}

                        <label htmlFor="application-subject">Subject</label>
                        <input
                            id="application-subject"
                            name="subject"
                            value={subject}
                            onChange={event => setSubject(event.target.value)}
                            placeholder="Add a short subject"
                            maxLength={160}
                            required
                            disabled={Boolean(applicationId) || loading || generating}
                        />

                        <label htmlFor="application-description">Description</label>
                        <textarea
                            id="application-description"
                            name="description"
                            value={description}
                            onChange={event => setDescription(event.target.value)}
                            placeholder="Include the details needed to review your request"
                            rows={5}
                            maxLength={3000}
                            required
                            disabled={Boolean(applicationId) || loading || generating}
                        />
                        <span className="application-character-count">{description.length}/3000</span>

                        <label htmlFor="application-urgency">Urgency</label>
                        <select
                            id="application-urgency"
                            name="urgency"
                            value={urgency}
                            onChange={event => setUrgency(event.target.value)}
                            required
                            disabled={Boolean(applicationId) || loading}
                        >
                            <option value="Low">Low</option>
                            <option value="Normal">Normal</option>
                            <option value="High">High</option>
                        </select>

                        <fieldset className="application-attachments" disabled={Boolean(applicationId) || loading}>
                            <legend>Supporting documents</legend>
                            <p>Attach up to {MAX_ATTACHMENTS} files. PDF, JPG, JPEG, PNG, and DOCX are supported (maximum 10 MB each).</p>
                            <label htmlFor="application-attachments-input">Choose documents</label>
                            <input
                                id="application-attachments-input"
                                type="file"
                                multiple
                                accept=".pdf,.jpg,.jpeg,.png,.docx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                onChange={handleAttachmentSelection}
                            />
                            {attachments.length > 0 && <ul className="application-attachment-list">
                                {attachments.map(item => <li key={item.id}>
                                    <span><strong>{item.file.name}</strong><small>{formatFileSize(item.file.size)}{item.uploaded ? ' · Uploaded' : item.error ? ` · Failed: ${item.error}` : ''}</small></span>
                                    <button type="button" onClick={() => removeAttachment(item.id)} disabled={Boolean(applicationId) || loading} aria-label={`Remove ${item.file.name}`}>Remove</button>
                                </li>)}
                            </ul>}
                            {attachmentError && <p className="application-error" role="alert">{attachmentError}</p>}
                        </fieldset>

                        {uploadProgress && <p className="application-upload-progress" role="status">{uploadProgress}</p>}

                        {error && <p className="application-error" role="alert">{error}</p>}

                        <button className="application-submit" type="submit" disabled={loading}>
                            {loading ? (applicationId ? 'Uploading documents…' : 'Submitting…') : applicationId ? 'Retry failed uploads' : 'Submit application'}
                        </button>
                    </form>
                )}
            </section>
        </main>
    );
}

export default NewApplication;
