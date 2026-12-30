import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;

public class Step4 {
    static String q(String s) { // quote text for JSON; a library such as Jackson does this for you
        if (s == null) return "null";
        StringBuilder out = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 32) out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        return out.append('"').toString();
    }
    static String summarise(String query) { return query.trim().split("\\s+")[0]; } // drop the values
    static synchronized void logEvent(String type, String fields) {
        String line = "{\"ts\":" + q(Instant.now().toString()) + ",\"event_type\":" + q(type) + "," + fields + "}\n";
        try {
            Files.writeString(Path.of("events.jsonl"), line, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            System.err.println("LOGGING FAILED: " + e.getMessage());
        }
    }

    // Your request handler. identity must come from your sign-in check, never from the request text.
    static String runTool(String identity, String tool, String query, String sessionId) {
        boolean authorized = "report-agent".equals(identity);
        logEvent("TELEM-008", "\"agent_identity\":" + q(identity) + ",\"tool\":" + q(tool)
                + ",\"authorized\":" + authorized + ",\"arguments_summary\":" + q(summarise(query))
                + ",\"session_id\":" + q(sessionId));
        if (!authorized) return "refused";
        return "ran"; // do the real work here
    }

    public static void main(String[] args) {
        runTool("report-agent", "warehouse.query", "SELECT 1", "s-1");
        runTool(null, "warehouse.query", "SELECT name FROM sys.servers", "s-2");
    }
}
