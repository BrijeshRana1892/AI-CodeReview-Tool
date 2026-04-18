import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import DiffViewer from '../src/components/DiffViewer';

const sampleDiff = {
  headSha: 'abc',
  raw: '',
  files: [
    {
      from: 'src/hello.js',
      to: 'src/hello.js',
      additions: 2,
      deletions: 1,
      chunks: [
        {
          content: '@@ -1,3 +1,4 @@',
          changes: [
            { type: 'normal', ln1: 1, ln2: 1, content: ' function hello() {' },
            { type: 'del', ln: 2, content: "-  return 'hi';" },
            { type: 'add', ln: 2, content: "+  return 'hello';" },
            { type: 'add', ln: 3, content: '+  // greeting' },
            { type: 'normal', ln1: 3, ln2: 4, content: ' }' },
          ],
        },
      ],
    },
  ],
};

describe('DiffViewer', () => {
  it('renders file header and additions/deletions', () => {
    render(<DiffViewer diff={sampleDiff} />);
    expect(screen.getByText('src/hello.js')).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.getByText('-1')).toBeInTheDocument();
  });

  it('renders hunk header', () => {
    render(<DiffViewer diff={sampleDiff} />);
    expect(screen.getByLabelText('hunk-header')).toHaveTextContent('@@ -1,3 +1,4 @@');
  });

  it('renders added and deleted lines', () => {
    render(<DiffViewer diff={sampleDiff} />);
    expect(screen.getByText(/return 'hello';/)).toBeInTheDocument();
    expect(screen.getByText(/return 'hi';/)).toBeInTheDocument();
    expect(screen.getByText(/greeting/)).toBeInTheDocument();
  });

  it('renders empty state when no files', () => {
    render(<DiffViewer diff={{ files: [] }} />);
    expect(screen.getByText(/no file changes/i)).toBeInTheDocument();
  });
});
