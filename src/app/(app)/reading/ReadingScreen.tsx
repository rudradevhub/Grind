'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Bar } from '@/components/ui/Progress';
import { Badge, EmptyState, Segmented, Stat } from '@/components/ui/Bits';
import { Sheet, ConfirmSheet } from '@/components/ui/Sheet';
import { Field, Input } from '@/components/ui/Field';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { useToday } from '@/lib/store/hooks';
import { lastNDays } from '@/lib/domain/dates';
import type { Book, BookStatus } from '@/lib/types';

const QUICK_PAGES = [5, 10, 20, 30];

const STATUS_LABEL: Record<BookStatus, string> = {
  reading: 'Reading',
  want: 'Want to read',
  completed: 'Finished',
};

/**
 * The reading tracker.
 *
 * Kept intentionally thin — no covers, no ratings, no reviews. The only job is
 * to make "I read 18 pages" a two-tap entry, because that is what feeds the
 * reading habit and the streak.
 */
export function ReadingScreen() {
  const { data } = useStore();
  const actions = useActions();
  const today = useToday();
  const params = useSearchParams();

  const [tab, setTab] = useState<BookStatus>('reading');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [logging, setLogging] = useState<Book | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Book | null>(null);

  // Quick-add deep link (?new=1).
  //
  // Keyed on the serialised query string, not on the params object.
  // useSearchParams() hands back a fresh object on every render, so depending on
  // it directly would re-run this effect continuously and pop the editor open
  // again every time the user closed it.
  const search = params.toString();
  useEffect(() => {
    if (new URLSearchParams(search).get('new') === '1') {
      setEditing(null);
      setEditorOpen(true);
    }
  }, [search]);

  const books = useMemo(
    () => data.books.filter((b) => b.status === tab).sort((a, b) => a.sort_order - b.sort_order),
    [data.books, tab],
  );

  const pagesToday = useMemo(
    () => data.readingSessions.filter((s) => s.date === today).reduce((sum, s) => sum + s.pages, 0),
    [data.readingSessions, today],
  );

  const pagesWeek = useMemo(() => {
    const days = new Set(lastNDays(today, 7));
    return data.readingSessions.filter((s) => days.has(s.date)).reduce((sum, s) => sum + s.pages, 0);
  }, [data.readingSessions, today]);

  const finished = data.books.filter((b) => b.status === 'completed').length;

  return (
    <div className="mx-auto w-full max-w-[820px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Reading"
        subtitle={`${pagesToday} ${pagesToday === 1 ? 'page' : 'pages'} today`}
        action={
          <Button
            variant="primary"
            className="hidden sm:inline-flex"
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus aria-hidden className="size-4" strokeWidth={2.4} />
            Add book
          </Button>
        }
      />

      <div className="grid grid-cols-3 gap-3 mb-5">
        <Card inset>
          <Stat value={pagesToday} label="Pages today" />
        </Card>
        <Card inset>
          <Stat value={pagesWeek} label="Last 7 days" />
        </Card>
        <Card inset>
          <Stat value={finished} label="Books finished" />
        </Card>
      </div>

      <Segmented
        label="Shelf"
        value={tab}
        onChange={setTab}
        className="mb-4"
        options={[
          { value: 'reading', label: 'Reading' },
          { value: 'want', label: 'Want to read' },
          { value: 'completed', label: 'Finished' },
        ]}
      />

      {books.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen aria-hidden className="size-5" />}
            title={tab === 'reading' ? 'Nothing on the go' : `Nothing in ${STATUS_LABEL[tab].toLowerCase()}`}
            message="Add a book and log pages as you go. It feeds your reading habit automatically."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
              >
                Add a book
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {books.map((book) => {
            const progress = book.total_pages ? Math.min(1, book.current_page / book.total_pages) : 0;
            return (
              <Card key={book.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(book);
                      setEditorOpen(true);
                    }}
                    className="min-w-0 text-left grow"
                  >
                    <p className="text-[16px] font-medium leading-snug">{book.title}</p>
                    {book.author ? <p className="text-[13px] text-ink-2 mt-0.5">{book.author}</p> : null}
                  </button>
                  {book.status === 'completed' ? <Badge tone="success">Finished</Badge> : null}
                </div>

                {book.total_pages ? (
                  <div className="mt-3">
                    <div className="flex items-baseline justify-between text-[13px] tnum mb-1.5">
                      <span className="text-ink-2">
                        {book.current_page} / {book.total_pages} pages
                      </span>
                      <span className="text-ink-3">{Math.round(progress * 100)}%</span>
                    </div>
                    <Bar value={progress} tone="success" />
                  </div>
                ) : (
                  <p className="text-[13px] text-ink-3 mt-2 tnum">Page {book.current_page}</p>
                )}

                {book.status !== 'completed' ? (
                  <div className="flex flex-wrap gap-2 mt-3.5">
                    {QUICK_PAGES.map((pages) => (
                      <button
                        key={pages}
                        type="button"
                        onClick={() => actions.logReading({ bookId: book.id, pages })}
                        className="h-9 px-3 rounded-[10px] bg-surface-2 text-ink-2 hover:text-ink text-[13px] font-medium press tnum"
                      >
                        +{pages}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLogging(book)}
                      className="h-9 px-3 rounded-[10px] bg-surface-2 text-ink-2 hover:text-ink text-[13px] font-medium press"
                    >
                      Custom
                    </button>
                    <div className="grow" />
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(book)}
                      aria-label={`Delete ${book.title}`}
                      className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-danger press"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2 mt-3.5">
                    <Button variant="ghost" size="sm" onClick={() => actions.updateBook(book, { status: 'reading' })}>
                      Read again
                    </Button>
                    <div className="grow" />
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(book)}
                      aria-label={`Delete ${book.title}`}
                      className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-danger press"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Button
        variant="secondary"
        size="lg"
        block
        className="mt-4 sm:hidden"
        onClick={() => {
          setEditing(null);
          setEditorOpen(true);
        }}
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.4} />
        Add book
      </Button>

      <div className="h-8" />

      <BookEditor open={editorOpen} onClose={() => setEditorOpen(false)} book={editing} />

      <LogPagesSheet book={logging} onClose={() => setLogging(null)} />

      {confirmDelete ? (
        <ConfirmSheet
          open
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => {
            actions.deleteBook(confirmDelete.id);
            setConfirmDelete(null);
          }}
          title={`Remove ${confirmDelete.title}?`}
          message="The pages you already logged stay in your reading history and your analytics."
          confirmLabel="Remove book"
        />
      ) : null}
    </div>
  );
}

function BookEditor({ open, onClose, book }: { open: boolean; onClose: () => void; book: Book | null }) {
  const actions = useActions();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [currentPage, setCurrentPage] = useState('');
  const [status, setStatus] = useState<BookStatus>('reading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(book?.title ?? '');
    setAuthor(book?.author ?? '');
    setTotalPages(book?.total_pages ? String(book.total_pages) : '');
    setCurrentPage(book ? String(book.current_page) : '');
    setStatus(book?.status ?? 'reading');
    setError(null);
  }, [book, open]);

  function save() {
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Give the book a title.');
      return;
    }
    const total = totalPages.trim() ? Number(totalPages) : null;
    const current = currentPage.trim() ? Number(currentPage) : 0;
    if (total !== null && (!Number.isFinite(total) || total <= 0)) {
      setError('Page count must be a positive number.');
      return;
    }

    const payload = {
      title: trimmed,
      author: author.trim() || null,
      total_pages: total,
      current_page: Number.isFinite(current) ? Math.max(0, Math.round(current)) : 0,
      status,
    };

    if (book) actions.updateBook(book, payload);
    else actions.createBook(payload);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={book ? 'Edit book' : 'Add a book'}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="md" block onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" block onClick={save}>
            {book ? 'Save' : 'Add'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Title" error={error}>
          {({ id }) => (
            <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!book} maxLength={200} />
          )}
        </Field>
        <Field label="Author">
          {({ id }) => <Input id={id} value={author} onChange={(e) => setAuthor(e.target.value)} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Current page">
            {({ id }) => (
              <Input
                id={id}
                value={currentPage}
                onChange={(e) => setCurrentPage(e.target.value)}
                inputMode="numeric"
                type="text"
                className="tnum"
                placeholder="0"
              />
            )}
          </Field>
          <Field label="Total pages" hint="Optional">
            {({ id }) => (
              <Input
                id={id}
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                inputMode="numeric"
                type="text"
                className="tnum"
                placeholder="320"
              />
            )}
          </Field>
        </div>
        <div>
          <p className="text-[13px] font-medium text-ink-2 mb-2">Shelf</p>
          <Segmented
            label="Shelf"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'reading', label: 'Reading' },
              { value: 'want', label: 'Want to' },
              { value: 'completed', label: 'Finished' },
            ]}
          />
        </div>
      </div>
    </Sheet>
  );
}

function LogPagesSheet({ book, onClose }: { book: Book | null; onClose: () => void }) {
  const actions = useActions();
  const [pages, setPages] = useState('');

  useEffect(() => {
    if (book) setPages('');
  }, [book]);

  if (!book) return null;

  return (
    <Sheet open onClose={onClose} title="Log pages" description={book.title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = Number(pages);
          if (!Number.isFinite(parsed) || parsed <= 0) return;
          actions.logReading({ bookId: book.id, pages: Math.round(parsed) });
          onClose();
        }}
      >
        <Input
          value={pages}
          onChange={(e) => setPages(e.target.value)}
          inputMode="numeric"
          type="text"
          placeholder="How many pages?"
          aria-label="Pages read"
          className="text-center text-[17px] font-semibold tnum h-12"
          autoFocus
        />
        <Button type="submit" variant="primary" size="lg" block className="mt-3">
          Log pages
        </Button>
      </form>
    </Sheet>
  );
}
