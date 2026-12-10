import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ResponseContent } from "./response-content";

describe("ResponseContent", () => {
  const mockResponse = {
    status: 200,
    statusText: "OK",
    durationMs: 123,
    data: { message: "Hello, World!" },
    headers: {
      "Content-Type": "application/json",
      "X-Custom-Header": "CustomValue",
    },
  };

  it("exibe o status, statusText e duração da resposta", () => {
    const { getByText } = render(<ResponseContent response={mockResponse} />);

    expect(getByText(/200 OK/i)).toBeInTheDocument();
    expect(getByText(/123 ms/i)).toBeInTheDocument();
  });

  it.each([
    { status: 200, expectedClass: "bg-status-success-bg" },
    { status: 301, expectedClass: "bg-status-info-bg" },
    { status: 404, expectedClass: "bg-status-warning-bg" },
    { status: 500, expectedClass: "bg-status-error-bg" },
  ])(
    "aplica a classe correta para o status $status",
    ({ status, expectedClass }) => {
      const responseWithStatus = { ...mockResponse, status };
      const { getByText } = render(
        <ResponseContent response={responseWithStatus} />,
      );

      expect(getByText(new RegExp(`${status}`, "i"))).toHaveClass(expectedClass);
    },
  );

  it("exibe uma mensagem quando não há corpo na resposta", () => {
    const responseWithoutBody = { ...mockResponse, data: null };
    const { getByText } = render(
      <ResponseContent response={responseWithoutBody} />,
    );

    expect(getByText(/sem conteúdo no corpo da resposta/i)).toBeInTheDocument();
  });
});
