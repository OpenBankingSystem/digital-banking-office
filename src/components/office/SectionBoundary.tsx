import { Component, type ReactNode } from 'react';
import { BUTTON, Problem } from './kit';

/** A mistake in one section must not blank the whole office. */
export class SectionBoundary extends Component<{ uk: boolean; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const { uk } = this.props;
    return <div className="space-y-3"><Problem text={uk ? 'Цей розділ не вдалося показати. Ваші дані не змінено.' : 'This section could not be shown. Your data have not been changed.'} />
      <button className={BUTTON} onClick={() => this.setState({ failed: false })}>{uk ? 'Відкрити ще раз' : 'Open again'}</button></div>;
  }
}
