import { expect, test } from "@playwright/test";

const supportedQuestion = "Pro plan includes how many team members?";
const unsupportedQuestion = "Does the product support HIPAA on-prem private deployment?";

test("supported and unsupported questions complete the demo path", async ({ page }) => {
  await page.route("**/chat/stream", async (route) => {
    const body = route.request().postDataJSON() as { message?: string };

    if (body.message === supportedQuestion) {
      await route.fulfill({
        contentType: "text/event-stream",
        body: toSse([
          ["retrieval.started", { messageId: "msg_supported" }],
          [
            "retrieval.completed",
            {
              chunks: [
                {
                  id: "chunk_pricing_pro",
                  documentId: "doc_pricing",
                  title: "Pricing and Plans",
                  section: "Pro Plan",
                  text: "The Pro plan includes 10 team members.",
                  score: 0.86,
                  rerankScore: 0.94,
                  rerankReason: "keywordHits=3;titleBoost=0.12"
                }
              ]
            }
          ],
          ["answer.delta", { text: "The Pro plan includes 10 team members." }],
          ["answer.completed", { answer: "The Pro plan includes 10 team members." }],
          [
            "citations.completed",
            {
              citations: [
                {
                  chunkId: "chunk_pricing_pro",
                  documentId: "doc_pricing",
                  title: "Pricing and Plans",
                  section: "Pro Plan",
                  quote: "The Pro plan includes 10 team members.",
                  score: 0.86
                }
              ]
            }
          ]
        ])
      });
      return;
    }

    await route.fulfill({
      contentType: "text/event-stream",
      body: toSse([
        ["retrieval.started", { messageId: "msg_unsupported" }],
        ["retrieval.completed", { chunks: [] }],
        [
          "answer.completed",
          {
            answer:
              "I do not have enough knowledge base information to answer this safely."
          }
        ],
        ["citations.completed", { citations: [] }],
        [
          "ticket.created",
          {
            ticketId: "ticket_hipaa",
            summary: "Needs human review for HIPAA on-prem private deployment."
          }
        ]
      ])
    });
  });

  await page.goto("/chat");

  await page.getByLabel("Ask a product question").fill(supportedQuestion);
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("The Pro plan includes 10 team members.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Citations" })).toBeVisible();
  await expect(page.getByText("Pricing and Plans")).toBeVisible();

  await page.getByLabel("Ask a product question").fill(unsupportedQuestion);
  await page.getByRole("button", { name: "Send" }).click();

  await expect(
    page.getByText("I do not have enough knowledge base information to answer this safely.")
  ).toBeVisible();
  await expect(page.getByText("Ticket created")).toBeVisible();
  await expect(page.getByText("ticket_hipaa")).toBeVisible();
});

function toSse(events: Array<[string, unknown]>): string {
  return events
    .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join("");
}
