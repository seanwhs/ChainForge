// Run (Java 11+): java McpLogger.java   (writes events.jsonl)
import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

public class McpLogger {
    // Small JSON writer for flat records. In a real project, use a JSON library such as Jackson.
    static String json(Object v) {
        if (v == null || v instanceof Boolean || v instanceof Number) return String.valueOf(v);
        StringBuilder s = new StringBuilder("\"");
        for (char c : v.toString().toCharArray()) {
            if (c == '"' || c == '\\') s.append('\\').append(c);
            else if (c < 32) s.append(String.format("\\u%04x", (int) c));
            else s.append(c);
        }
        return s.append('"').toString();
    }

    static final Map<String, List<String>> REQUIRED = Map.of(
            "TELEM-008", List.of("agent_identity", "tool", "authorized"),
            "TELEM-009", List.of("credential_name", "ttl_seconds", "issuer_auth"),
            "TELEM-010", List.of("login_name", "server", "client_host"));

    static synchronized void logEvent(String type, Object... pairs) throws IOException {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("ts", Instant.now().toString());
        r.put("event_type", type);
        for (int i = 0; i < pairs.length; i += 2) r.put((String) pairs[i], pairs[i + 1]);
        for (String name : REQUIRED.getOrDefault(type, List.of()))
            if (!r.containsKey(name)) throw new IllegalArgumentException(type + " is missing " + name);
        String line = r.entrySet().stream().map(e -> json(e.getKey()) + ":" + json(e.getValue()))
                .collect(Collectors.joining(",", "{", "}\n"));
        Files.writeString(Path.of("events.jsonl"), line, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }

    public static void main(String[] args) throws IOException {
        // Summarise arguments and log credential names only, never secrets.
        logEvent("TELEM-008", "agent_identity", null, "tool", "warehouse.query",
                "arguments_summary", "list servers", "authorized", false, "session_id", "s-1");
        logEvent("TELEM-008", "agent_identity", null, "tool", "warehouse.exec",
                "arguments_summary", "remote query (redacted)", "authorized", false, "session_id", "s-1");
        logEvent("TELEM-009", "credential_name", "demo_daily", "audience", "*", "scope", "read",
                "ttl_seconds", 86400, "issuer_auth", "None");
        logEvent("TELEM-010", "login_name", "demo_daily", "server", "wh-a", "client_host", "sbx-1", "result", "success");
    }
}
