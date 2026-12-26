
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';
import './notificationBell.css';

function formatNotificationDate(value) {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? ''
        : date.toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
}

function NotificationBell({ role }) {
    const navigate = useNavigate();

    const [userId, setUserId] = useState(null);
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Fetch notifications and unread count
    const refreshNotifications = useCallback(async (currentUserId) => {
        if (!currentUserId) return;

        setLoading(true);
        setError('');

        try {
            const [
                { data, error: queryError },
                { count, error: countError }
            ] = await Promise.all([

                // Fetch notification records
                supabase
                    .from('notifications')
                    .select(
                        'id, application_id, message, created_at, is_read'
                    )
                    .eq('user_id', currentUserId)
                    .order('created_at', { ascending: false })
                    .limit(30),

                // Count unread notifications
                supabase
                    .from('notifications')
                    .select('id', {
                        count: 'exact',
                        head: true
                    })
                    .eq('user_id', currentUserId)
                    .eq('is_read', false)
            ]);

            if (queryError) throw queryError;
            if (countError) throw countError;

            setNotifications(data ?? []);
            setUnreadCount(count ?? 0);

        } catch (queryError) {
            console.error(
                'Notification loading error:',
                queryError
            );

            setError(
                queryError.message ||
                'Notifications could not be loaded.'
            );

        } finally {
            setLoading(false);
        }
    }, []);

    // Get logged-in user
    useEffect(() => {
        let active = true;

        async function loadUser() {
            const { data, error: authError } =
                await supabase.auth.getUser();

            if (!active) return;

            if (authError || !data.user) return;

            setUserId(data.user.id);
            await refreshNotifications(data.user.id);
        }

        loadUser();

        return () => {
            active = false;
        };
    }, [refreshNotifications]);

    // Open and close notification list
    async function toggleList() {
        const nextOpen = !open;

        setOpen(nextOpen);

        if (nextOpen && userId) {
            await refreshNotifications(userId);
        }
    }

    // Mark notification as read and open application
    async function openNotification(notification) {

        if (!notification.is_read) {

            const { error: updateError } = await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('id', notification.id)
                .eq('user_id', userId)
                .eq('is_read', false);

            if (updateError) {
                console.error(
                    'Notification update error:',
                    updateError
                );

                setError(
                    updateError.message ||
                    'This notification could not be marked as read.'
                );

                return;
            }

            setNotifications(current =>
                current.map(item =>
                    item.id === notification.id
                        ? { ...item, is_read: true }
                        : item
                )
            );

            setUnreadCount(count => Math.max(0, count - 1));
        }

        setOpen(false);

        if (!notification.application_id) return;

        const detailPath =
            role === 'teacher'
                ? '/tdashboard/applications/'
                : '/sdashboard/applications/';

        navigate(`${detailPath}${notification.application_id}`);
    }

    return (
        <div className="notification-bell-wrap">

            {/* Notification Bell */}
            <button
                className="notification-bell-button"
                type="button"
                onClick={toggleList}
                aria-label={`Notifications${unreadCount
                        ? `, ${unreadCount} unread`
                        : ''
                    }`}
                aria-expanded={open}
            >
                <span aria-hidden="true">🔔</span>

                {unreadCount > 0 && (
                    <span className="notification-unread-count">
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            {/* Notification Dropdown */}
            {open && (
                <section
                    className="notification-popover"
                    aria-label="Notifications"
                >

                    <header>
                        <h2>Notifications</h2>

                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            aria-label="Close notifications"
                        >
                            ×
                        </button>
                    </header>

                    {loading ? (
                        <p className="notification-empty">
                            Loading notifications…
                        </p>
                    ) : error ? (
                        <p
                            className="notification-error"
                            role="alert"
                        >
                            {error}
                        </p>
                    ) : notifications.length === 0 ? (
                        <p className="notification-empty">
                            You have no notifications yet.
                        </p>
                    ) : (
                        <ul>
                            {notifications.map(notification => (
                                <li key={notification.id}>

                                    <button
                                        className={`notification-item${notification.is_read
                                                ? ''
                                                : ' is-unread'
                                            }`}
                                        type="button"
                                        onClick={() =>
                                            openNotification(notification)
                                        }
                                    >

                                        <strong>
                                            {notification.message
                                                ? 'Application Update'
                                                : 'Notification'}
                                        </strong>

                                        <span>
                                            {notification.message}
                                        </span>

                                        <time
                                            dateTime={notification.created_at}
                                        >
                                            {formatNotificationDate(
                                                notification.created_at
                                            )}
                                        </time>

                                    </button>

                                </li>
                            ))}
                        </ul>
                    )}

                </section>
            )}

        </div>
    );
}

export default NotificationBell;
