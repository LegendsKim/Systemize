import type { ProjectQuestion } from "../project-answers";

interface ProjectQuestionsProps {
  readonly id: string;
  readonly heading: string;
  readonly questions: readonly ProjectQuestion[];
}

/**
 * Question-and-answer list for the projects area.
 *
 * Same native `<details>` pattern and classes as the home FAQ, so keyboard behaviour and
 * styling stay identical. The answer text is rendered verbatim: the `FAQPage` JSON-LD
 * reads the same strings, and the two must not diverge.
 *
 * A Server Component.
 */
export function ProjectQuestions({ id, heading, questions }: ProjectQuestionsProps) {
  const headingId = `${id}-heading`;

  return (
    <section id={id} className="project-questions" aria-labelledby={headingId}>
      <h2 id={headingId}>{heading}</h2>
      <div className="faq-list">
        {questions.map((entry) => (
          <details
            key={entry.id}
            id={`${id}-${entry.id}`}
            className="faq-entry"
            name={id}
          >
            <summary className="faq-question">
              <h3 className="faq-question-text">{entry.question}</h3>
              <span className="faq-toggle" aria-hidden="true">
                <svg
                  viewBox="0 0 16 16"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  focusable="false"
                >
                  <path d="M3 8h10" />
                  <path className="faq-toggle-stem" d="M8 3v10" />
                </svg>
              </span>
            </summary>
            <p className="faq-answer">{entry.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
