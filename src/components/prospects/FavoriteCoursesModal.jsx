import { useEffect, useState } from 'react';
import Modal from '../Modal.jsx';

export default function FavoriteCoursesModal({ prospect, onClose }) {
  const [courses, setCourses] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ favoritesFor: prospect.id });
    fetch(`/api/courses?${query}`, { signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setCourses(result.favorites);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Saved courses are temporarily unavailable.');
      });
    return () => controller.abort();
  }, [prospect.id]);

  return (
    <Modal title="Favorite Courses" subtitle={prospect.fullName} onClose={onClose}>
      {error ? <p role="alert">{error}</p> : !courses ? <p role="status">Loading saved courses…</p>
        : !courses.length ? <p>No favorite courses saved.</p>
        : <ul className="divide-y divide-border">
            {courses.map(course => (
              <li key={course.id} className="py-3">
                {course.url
                  ? <a href={course.url} target="_blank" rel="noopener noreferrer" className="font-medium text-navy underline">{course.title}</a>
                  : <span className="font-medium">{course.title}</span>}
                {course.university && <p className="text-sm text-text-muted">{course.university}</p>}
              </li>
            ))}
          </ul>}
    </Modal>
  );
}
