import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;

public class Step3 {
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

    public static void main(String[] args) {
        logEvent("TELEM-008", "\"agent_identity\":null,\"tool\":" + q("warehouse.query") + ",\"authorized\":false,"
                + "\"arguments_summary\":" + q(summarise("SELECT * FROM users WHERE token = 'abc'")));
    }
}
