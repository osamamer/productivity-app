package org.osama;

import java.io.IOException;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@SpringBootApplication
public class SpringBootApp {
    public static void main(String[] args) {
        var context = SpringApplication.run(SpringBootApp.class, args);
        if ("1".equals(System.getenv("DESKTOP_SHUTDOWN_ON_STDIN"))
                && context.getEnvironment().matchesProfiles("desktop")) {
            Thread.ofVirtual().name("desktop-parent").start(() -> {
                // Electron closes this pipe on exit. Windows process signals terminate the
                // JVM without running its normal shutdown hooks.
                try {
                    while (System.in.read() != -1) {
                        // Only the end of the pipe signals shutdown.
                    }
                } catch (IOException ignored) {
                    // A broken parent pipe also means the shell is gone.
                }
                System.exit(0);
            });
        }
    }
}
