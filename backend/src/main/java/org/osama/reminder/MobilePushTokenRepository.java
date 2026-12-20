package org.osama.reminder;

import org.osama.user.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface MobilePushTokenRepository extends JpaRepository<MobilePushToken, String> {
    List<MobilePushToken> findAllByUserId(String userId);

    Optional<MobilePushToken> findByToken(String token);

    @Query("select distinct user from MobilePushToken token join token.user user")
    List<User> findUsersWithTokens();
}
