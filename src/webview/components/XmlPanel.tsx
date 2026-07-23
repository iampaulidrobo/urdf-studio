import { useEffect, useRef, useState } from 'react';
import { ValidationIssue } from '../../shared/types';

interface XmlPanelProps {
  xml: string;
  issues: ValidationIssue[];
  parseError: string | null;
  onEdit: (text: string) => void;
}

export function XmlPanel({ xml, issues, parseError, onEdit }: XmlPanelProps): JSX.Element {
  const [draft, setDraft] = useState(xml);
  const editing = useRef(false);

  // Sync external XML into the textarea unless the user is actively typing.
  useEffect(() => {
    if (!editing.current) {
      setDraft(xml);
    }
  }, [xml]);

  const handleChange = (value: string): void => {
    editing.current = true;
    setDraft(value);
    onEdit(value);
  };

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return (
    <div className="panel xml-panel">
      <div className="panel-header">
        Generated URDF
        <span className="xml-status">
          {parseError ? (
            <span className="badge badge-error">XML error</span>
          ) : (
            <>
              {errors.length > 0 && (
                <span className="badge badge-error">{errors.length} error(s)</span>
              )}
              {warnings.length > 0 && (
                <span className="badge badge-warn">{warnings.length} warning(s)</span>
              )}
              {errors.length === 0 && warnings.length === 0 && (
                <span className="badge badge-ok">valid</span>
              )}
            </>
          )}
        </span>
      </div>
      <div className="xml-body">
        <textarea
          className="xml-text"
          spellCheck={false}
          value={draft}
          onBlur={() => {
            editing.current = false;
          }}
          onChange={(e) => handleChange(e.target.value)}
        />
        {(parseError || issues.length > 0) && (
          <div className="issues">
            {parseError && <div className="issue issue-error">Parse: {parseError}</div>}
            {issues.map((issue, i) => (
              <div key={i} className={`issue issue-${issue.severity}`}>
                {issue.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
