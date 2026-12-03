import { cn } from "@/lib/utils";

const FAQ_ITEMS = [
  {
    question: "What is a MediSynth Medical ID?",
    answer:
      "A unique ID that keeps all of your medical records in one place. Instead of carrying paper reports, you share your Medical ID and the right people get access to your history.",
  },
  {
    question: "Who can see my records?",
    answer:
      "Only you, and the doctors you grant access to. Access is consent-based, and you stay in control of who can view your health history.",
  },
  {
    question: "What kinds of documents can I upload?",
    answer:
      "Prescriptions, lab reports, imaging reports, discharge summaries, and other medical documents. MediSynth reads them and adds the key details to your timeline.",
  },
  {
    question: "How does MediSynth help my doctor?",
    answer:
      "Doctors get a concise summary of your diagnoses, medications, allergies, and lab trends, so consultations spend less time piecing together old paperwork.",
  },
];

export const FAQ = () => {
  return (
    <section
      id="faq"
      className={cn(
        "w-full scroll-mt-24",
        "px-4 py-20 sm:px-6 lg:px-8 lg:py-28",
        "border-t border-neutral-100 bg-white",
        "text-neutral-900",
      )}
    >
      <div
        className={cn(
          "mx-auto w-full max-w-7xl",
          "grid grid-cols-1 lg:grid-cols-12",
          "gap-12 lg:gap-16",
          "items-start",
        )}
      >
        <div
          className={cn("lg:col-span-4", "lg:sticky lg:top-28 lg:self-start")}
        >
          <h2
            className={cn(
              "text-2xl sm:text-3xl",
              "font-semibold tracking-tight",
              "text-neutral-900",
            )}
          >
            Questions &amp; answers
          </h2>
          <p
            className={cn(
              "mt-3",
              "text-sm leading-relaxed",
              "text-neutral-500",
            )}
          >
            Everything you need to know before getting started.
          </p>
          <a
            href="mailto:support@medisynth.health"
            className={cn(
              "mt-5 inline-flex items-center gap-1.5",
              "font-secondary text-sm font-semibold",
              "text-neutral-900",
            )}
          >
            <span className={cn("hover:underline hover:underline-offset-3")}>
              Still stuck? Contact support
            </span>
            <span aria-hidden="true">&rarr;</span>
          </a>
        </div>

        <div className={cn("lg:col-span-8", "space-y-8 sm:space-y-10")}>
          {FAQ_ITEMS.map((item) => (
            <div key={item.question}>
              <h3 className={cn("text-base font-semibold", "text-neutral-900")}>
                {item.question}
              </h3>
              <p
                className={cn(
                  "mt-2 max-w-2xl",
                  "text-sm sm:text-[15px] leading-relaxed",
                  "text-neutral-500",
                )}
              >
                {item.answer}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
