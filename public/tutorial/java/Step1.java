import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;

public class Step1 {
    public static void main(String[] args) throws IOException {
        String line = "{\"ts\":\"" + Instant.now() + "\",\"event_type\":\"TELEM-008\","
                + "\"agent_identity\":null,\"tool\":\"warehouse.query\",\"authorized\":false}\n";
        Files.writeString(Path.of("events.jsonl"), line, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }
}
